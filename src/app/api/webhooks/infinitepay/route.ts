import { getStore } from "@/lib/db";
import { hasInfinitePay } from "@/lib/env";
import { confirmInfinitePayPayment } from "@/lib/orders/service";
import { clientIp, rateLimit } from "@/lib/rate-limit";

/**
 * POST /api/webhooks/infinitepay
 *
 * Corpo (docs do Checkout Integrado): { invoice_slug, amount, paid_amount,
 * installments, capture_method, transaction_nsu, order_nsu, receipt_url, items }.
 *
 * O webhook da InfinitePay NÃO é assinado: o corpo nunca é confiável. Usamos só
 * order_nsu + invoice_slug + transaction_nsu para conferir em /payment_check.
 *
 * Respostas (a InfinitePay reenvia qualquer coisa diferente de 2xx):
 *  200 processado ou ignorado (pedido desconhecido, corpo inválido)
 *  400 a InfinitePay ainda não confirma o pagamento → reenvia depois
 *  500 falha temporária (banco/rede)
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function reply(status: number, extra: Record<string, unknown> = {}) {
  return Response.json({ received: status === 200, ...extra }, { status });
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

export async function POST(request: Request) {
  if (!hasInfinitePay()) return reply(200, { ignored: true });

  const limit = rateLimit(`webhook-ip:${clientIp(request)}`, { limit: 120, windowMs: 60_000 });
  if (!limit.ok) return reply(429);

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const orderNsu = str(body?.order_nsu);
  const slug = str(body?.invoice_slug ?? body?.slug);
  const transactionNsu = str(body?.transaction_nsu);
  if (!UUID_RE.test(orderNsu) || !slug || !transactionNsu) return reply(200, { ignored: true });

  try {
    const order = await getStore().getOrder(orderNsu);
    if (!order || order.payment.provider !== "infinitepay") return reply(200, { ignored: true });
    const res = await confirmInfinitePayPayment(order, { transactionNsu, slug });
    if (res.paid) return reply(200, { status: res.order.status });
    if (res.order.status === "cancelled") return reply(200, { ignored: true });
    return reply(400, { error: "not_paid" });
  } catch (err) {
    console.error("[webhook/infinitepay] falha:", err instanceof Error ? err.message : "desconhecido");
    return reply(500, { error: "temporary" });
  }
}
