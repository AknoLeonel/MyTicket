import "server-only";
import { getStore } from "@/lib/db";
import { sendTicketsEmail } from "@/lib/email";
import {
  getPaymentProvider,
  getProviderFor,
  type PaymentInfo,
  type PaymentProvider,
} from "@/lib/payments";
import { checkInfinitePayPayment } from "@/lib/payments/infinitepay";
import type { Buyer, Order, Ticket } from "@/lib/types";

/**
 * Orquestração de pedidos: reserva → cobrança PIX → confirmação → e-mail.
 * Usado SOMENTE pelas rotas do módulo de pagamentos (src/app/api/...).
 */

export class OrderServiceError extends Error {
  constructor(
    readonly code: "payment_failed" | "store_failed",
    message: string,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = "OrderServiceError";
  }
}

export type CreateOrderResult =
  | { ok: true; order: Order }
  | { ok: false; error: "sold_out" | "insufficient"; remaining: number }
  | { ok: false; error: "pending_exists"; orderId: string | null };

/** Folga entre o fim do PIX no provedor e o fim da reserva (atraso de webhook/relógio). */
const RESERVATION_GRACE_MS = 60_000;

/**
 * 1. reserva atômica no store (preço por lote calculado lá; provedor já gravado)
 * 2. cria a cobrança PIX no provedor
 * 3. grava os dados do PIX no pedido e estende a reserva até o fim do PIX
 *    (+ folga) — o PIX nunca fica pagável com as vagas já liberadas.
 * Se o PIX falhar, o pedido é cancelado (libera a reserva) e lança OrderServiceError.
 */
export async function createOrderWithPayment(input: { buyer: Buyer; quantity: number }): Promise<CreateOrderResult> {
  const store = getStore();
  const provider = getPaymentProvider();
  const created = await store.createOrder({ ...input, provider: provider.name });
  if ("error" in created) {
    if (created.error === "pending_exists") return { ok: false, error: created.error, orderId: created.orderId };
    return { ok: false, error: created.error, remaining: created.remaining };
  }

  const order = created.order;
  try {
    const pix = await provider.createPix(order);
    const pixEnd = Date.parse(pix.expiresAt);
    const updated = await store.attachPayment(order.id, {
      provider: pix.provider,
      paymentId: pix.paymentId,
      pixCode: pix.pixCode,
      pixQrBase64: pix.pixQrBase64,
      checkoutUrl: pix.checkoutUrl ?? null,
      expiresAt: Number.isFinite(pixEnd) ? new Date(pixEnd + RESERVATION_GRACE_MS).toISOString() : undefined,
    });
    if (!updated) throw new OrderServiceError("store_failed", "Pedido sumiu ao anexar o pagamento");
    return { ok: true, order: updated };
  } catch (err) {
    console.error(`[orders] falha ao gerar PIX do pedido ${order.code} (${provider.name}):`, describeError(err));
    await cancelWithRetry(order);
    if (err instanceof OrderServiceError) throw err;
    throw new OrderServiceError("payment_failed", "Não foi possível gerar o PIX", err);
  }
}

/** Cancela (libera a reserva) tentando 2x — uma falha transitória não deve segurar vagas por 30 min. */
async function cancelWithRetry(order: Order) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await getStore().cancelOrder(order.id);
      return;
    } catch (e) {
      console.error(`[orders] falha ao cancelar pedido ${order.code} (tentativa ${attempt}):`, describeError(e));
    }
  }
}

/**
 * Envia o e-mail dos ingressos se o pedido está pago e o envio ainda é devido
 * (email_sent_at nulo). Chamado na confirmação e de novo pela página do pedido
 * / polling / webhook — então uma falha do Resend ou um processo morto no meio
 * é recuperado depois. Nunca lança. (O Resend usa idempotencyKey por pedido,
 * o que evita duplicata em chamadas concorrentes.)
 */
export async function ensureTicketsEmailed(order: Order, tickets?: Ticket[]): Promise<void> {
  // Venda de revendedor/cortesia não tem e-mail: o ingresso vai pelo WhatsApp/tela.
  if (order.status !== "paid" || order.emailSentAt || order.channel !== "online") return;
  const store = getStore();
  try {
    // Relê: outra chamada (confirmação/polling) pode ter acabado de enviar.
    const fresh = await store.getOrder(order.id);
    if (!fresh || fresh.status !== "paid" || fresh.emailSentAt) return;
    const list = tickets ?? (await store.getTicketsByOrder(order.id));
    await sendTicketsEmail(fresh, list);
    await store.markEmailSent(order.id);
  } catch (err) {
    console.error(`[orders] pedido ${order.code} pago, mas o e-mail falhou (será tentado de novo):`, describeError(err));
  }
}

/**
 * Marca como pago (idempotente) e envia o e-mail se ainda for devido.
 * Nunca lança por causa do e-mail.
 */
export async function confirmPaid(
  orderId: string,
  paymentId: string,
): Promise<{ order: Order; tickets: Ticket[]; newlyPaid: boolean } | null> {
  const result = await getStore().markOrderPaid(orderId, paymentId);
  if (!result) return null;
  if (result.order.status === "paid") {
    await ensureTicketsEmailed(result.order, result.tickets);
  } else if (result.order.status === "cancelled") {
    // Pagamento aprovado para um pedido cancelado (ou expirado sem vaga): ação manual (estorno ou reemissão).
    console.warn(`[orders] ATENÇÃO: pagamento ${paymentId} aprovado para pedido CANCELADO ${result.order.code}`);
  }
  return result;
}

/** Aplica o estado do pagamento (vindo do provedor) ao pedido. Retorna o pedido atualizado. */
async function applyPaymentInfo(order: Order, info: PaymentInfo): Promise<Order> {
  const store = getStore();
  switch (info.status) {
    case "approved": {
      // Defesa extra: o pagamento precisa ser deste pedido e do valor certo.
      if (info.externalReference && info.externalReference !== order.id) {
        console.warn(`[orders] pagamento ${info.paymentId} não pertence ao pedido ${order.code}`);
        return order;
      }
      if (info.amountCents !== null && info.amountCents < order.totalCents) {
        console.warn(
          `[orders] pagamento ${info.paymentId} com valor ${info.amountCents} < total ${order.totalCents} (pedido ${order.code})`,
        );
        return order;
      }
      const res = await confirmPaid(order.id, info.paymentId);
      return res?.order ?? order;
    }
    case "rejected":
    case "cancelled":
      // Nunca derruba um pedido já pago por causa de um pagamento recusado (ex: tentativa duplicada).
      if (order.status === "paid" || order.status === "cancelled") return order;
      return (await store.cancelOrder(order.id)) ?? order;
    case "refunded":
      // Estorno/chargeback: só cancela se o estorno é do pagamento deste pedido.
      if (order.status === "cancelled") return order;
      if (order.payment.paymentId && order.payment.paymentId !== info.paymentId) return order;
      return (await store.cancelOrder(order.id)) ?? order;
    default:
      return order;
  }
}

// Evita martelar a API do provedor quando a página do pedido faz polling.
const lastSync = new Map<string, number>();
const SYNC_INTERVAL_MS = 4_000;

/**
 * Consulta o provedor e aplica o status (fallback do webhook).
 * Não lança: em erro de rede devolve o pedido como está.
 */
export async function syncPaymentStatus(order: Order, opts: { force?: boolean } = {}): Promise<Order> {
  const paymentId = order.payment.paymentId;
  if (!paymentId) return order;
  const provider = getProviderFor(order.payment.provider);
  if (!provider) return order;

  const now = Date.now();
  if (!opts.force && now - (lastSync.get(order.id) ?? 0) < SYNC_INTERVAL_MS) return order;
  lastSync.set(order.id, now);
  if (lastSync.size > 5_000) lastSync.clear();

  try {
    const info = await provider.getPayment(paymentId);
    if (!info) return order;
    return await applyPaymentInfo(order, info);
  } catch (err) {
    console.error(`[orders] falha ao sincronizar pagamento do pedido ${order.code}:`, describeError(err));
    return order;
  }
}

/**
 * Processa uma notificação de pagamento (webhook). Re-busca SEMPRE o pagamento
 * no provedor — o corpo da notificação nunca é confiável.
 * Lança em erro do provedor (para o webhook responder 5xx e o MP tentar de novo).
 */
export async function handlePaymentNotification(
  paymentId: string,
  provider: PaymentProvider,
): Promise<{ handled: boolean; orderId?: string; status?: string }> {
  const info = await provider.getPayment(paymentId);
  if (!info) return { handled: false };

  const store = getStore();
  let order: Order | null = null;
  if (info.externalReference) order = await store.getOrder(info.externalReference);
  order ??= await store.getOrderByPaymentId(info.paymentId);
  if (!order) return { handled: false };

  const updated = await applyPaymentInfo(order, info);
  return { handled: true, orderId: updated.id, status: updated.status };
}

const NSU_RE = /^[A-Za-z0-9_-]{1,100}$/;

/**
 * InfinitePay: confere o pagamento (webhook ou volta do checkout) em /payment_check
 * com order_nsu = id do pedido, e só então emite os ingressos.
 * `paid: false` = a InfinitePay ainda não confirma este pagamento para este pedido.
 * Lança em erro do provedor (o webhook responde 5xx e a InfinitePay reenvia).
 */
export async function confirmInfinitePayPayment(
  order: Order,
  input: { transactionNsu: string; slug: string },
): Promise<{ order: Order; paid: boolean }> {
  if (order.payment.provider !== "infinitepay") return { order, paid: false };
  if (order.status === "paid") return { order, paid: true };
  if (order.status === "cancelled") return { order, paid: false };
  if (!NSU_RE.test(input.transactionNsu) || !NSU_RE.test(input.slug)) return { order, paid: false };

  const check = await checkInfinitePayPayment({ orderNsu: order.id, ...input });
  if (!check.success || !check.paid) return { order, paid: false };
  if (check.amountCents !== null && check.amountCents < order.totalCents) {
    console.warn(
      `[orders] InfinitePay ${input.transactionNsu} com valor ${check.amountCents} < total ${order.totalCents} (pedido ${order.code})`,
    );
    return { order, paid: false };
  }
  const res = await confirmPaid(order.id, input.transactionNsu);
  const updated = res?.order ?? order;
  return { order: updated, paid: updated.status === "paid" };
}

/** Mensagem de erro sem stack/dados sensíveis para log. */
function describeError(err: unknown): string {
  if (err instanceof Error) {
    const cause = (err as { cause?: unknown }).cause;
    const causeMsg =
      cause && typeof cause === "object" && "message" in cause ? ` (causa: ${String(cause.message)})` : "";
    return `${err.name}: ${err.message}${causeMsg}`;
  }
  try {
    return JSON.stringify(err).slice(0, 500);
  } catch {
    return String(err);
  }
}
