import "server-only";
import { EVENT, SITE_URL } from "@/config/event";
import { env, isProduction } from "@/lib/env";
import type { Order } from "@/lib/types";
import { PaymentProviderError, type PaymentProvider, type PixCharge } from "./index";

/**
 * InfinitePay — Checkout Integrado (https://www.infinitepay.io/checkout-documentacao).
 *
 * Fluxo:
 *  1. POST /links cria a página de pagamento (PIX ou cartão) do pedido, com
 *     order_nsu = order.id, redirect_url = página do pedido e webhook_url.
 *  2. O comprador paga lá e volta para /pedido/<id>?order_nsu&slug&transaction_nsu…
 *  3. Webhook (sem assinatura) e/ou a volta trazem slug + transaction_nsu; o
 *     pagamento SEMPRE é conferido em POST /payment_check antes de emitir ingresso.
 *
 * Sem INFINITEPAY_API_KEY o link não expira e aceita mais de um pagamento; com
 * a chave, mandamos valid_until (= fim da reserva) e single_payment.
 */

const API = "https://api.checkout.infinitepay.io";
const TIMEOUT_MS = 10_000;

function handle(): string {
  const h = env.infinitePayHandle();
  if (!h) throw new PaymentProviderError("INFINITEPAY_HANDLE não configurado");
  return h;
}

function headers(): Record<string, string> {
  const key = env.infinitePayApiKey();
  return { "Content-Type": "application/json", Accept: "application/json", ...(key ? { "X-Api-Key": key } : {}) };
}

async function post(path: string, body: unknown): Promise<{ status: number; json: unknown }> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw new PaymentProviderError(`InfinitePay ${path}: falha de rede`, err);
  }
  const json: unknown = await res.json().catch(() => null);
  return { status: res.status, json };
}

/** Corpo do POST /links. Exportado para teste. */
export function buildLinkBody(order: Order, opts: { handle: string; siteUrl: string; withOptions: boolean }) {
  const https = opts.siteUrl.startsWith("https://");
  const phone = order.buyer.phone.replace(/\D/g, "");
  return {
    handle: opts.handle,
    order_nsu: order.id,
    items: order.lines.map((l) => ({
      quantity: l.quantity,
      price: l.unitPriceCents,
      description: `Ingresso ${EVENT.name} ${EVENT.edition} — ${l.lotName}`.slice(0, 120),
    })),
    redirect_url: `${opts.siteUrl}/pedido/${order.id}`,
    ...(https ? { webhook_url: `${opts.siteUrl}/api/webhooks/infinitepay` } : {}),
    customer: {
      name: order.buyer.name,
      email: order.buyer.email,
      ...(phone ? { phone_number: `+55${phone}` } : {}),
    },
    ...(opts.withOptions
      ? { options: { single_payment: true, valid_until: new Date(order.expiresAt).toISOString() } }
      : {}),
  };
}

function readUrl(json: unknown): string | null {
  const url = (json as { url?: unknown } | null)?.url;
  return typeof url === "string" && url.startsWith("https://") ? url : null;
}

export type InfinitePayCheck = {
  success: boolean;
  paid: boolean;
  /** Valor original cobrado, em centavos. */
  amountCents: number | null;
  captureMethod: string | null;
};

/** Confere um pagamento na InfinitePay. Lança em erro de rede/5xx (para tentar de novo). */
export async function checkInfinitePayPayment(input: {
  orderNsu: string;
  transactionNsu: string;
  slug: string;
}): Promise<InfinitePayCheck> {
  const { status, json } = await post("/payment_check", {
    handle: handle(),
    order_nsu: input.orderNsu,
    transaction_nsu: input.transactionNsu,
    slug: input.slug,
  });
  if (status >= 500) throw new PaymentProviderError(`InfinitePay /payment_check respondeu ${status}`);
  const r = (json ?? {}) as { success?: unknown; paid?: unknown; amount?: unknown; capture_method?: unknown };
  return {
    success: r.success === true,
    paid: r.paid === true,
    amountCents: typeof r.amount === "number" ? Math.round(r.amount) : null,
    captureMethod: typeof r.capture_method === "string" ? r.capture_method : null,
  };
}

export const infinitePayProvider: PaymentProvider = {
  name: "infinitepay",

  async createPix(order: Order): Promise<PixCharge> {
    const h = handle();
    if (!SITE_URL.startsWith("https://") && isProduction()) {
      console.error("[infinitepay] NEXT_PUBLIC_SITE_URL não é https — webhook DESATIVADO. Configure a URL pública https do site.");
    }
    const withOptions = Boolean(env.infinitePayApiKey());
    let { status, json } = await post("/links", buildLinkBody(order, { handle: h, siteUrl: SITE_URL, withOptions }));
    if (withOptions && status >= 400 && status < 500 && status !== 403) {
      // Opções recusadas (prazo/pagamento único): melhor vender sem elas do que não vender.
      console.error(`[infinitepay] /links recusou as opções (${status}); criando link sem prazo.`);
      ({ status, json } = await post("/links", buildLinkBody(order, { handle: h, siteUrl: SITE_URL, withOptions: false })));
    }
    const url = readUrl(json);
    if (status >= 400 || !url) {
      const detail = JSON.stringify(json ?? {}).slice(0, 300);
      throw new PaymentProviderError(`InfinitePay /links respondeu ${status}: ${detail}`);
    }
    return { provider: "infinitepay", paymentId: null, pixCode: null, pixQrBase64: null, checkoutUrl: url, expiresAt: order.expiresAt };
  },

  // Não há consulta só por id: a conferência é feita por checkInfinitePayPayment.
  async getPayment() {
    return null;
  },

  async getStatus() {
    return "unknown";
  },
};
