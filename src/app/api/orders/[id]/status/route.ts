import { after, connection } from "next/server";
import { getStore } from "@/lib/db";
import { ensureTicketsEmailed, syncPaymentStatus } from "@/lib/orders/service";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE = { "Cache-Control": "no-store" };

/**
 * GET /api/orders/[id]/status → { status, paidAt, expiresAt }
 * Para pedidos Mercado Pago ainda não pagos, consulta o MP (fallback do webhook).
 */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return Response.json({ error: "not_found" }, { status: 404, headers: NO_STORE });

  let order = await getStore().getOrder(id);
  if (!order) return Response.json({ error: "not_found" }, { status: 404, headers: NO_STORE });

  // "expired" também: um PIX pago depois do prazo ainda emite os ingressos.
  if (order.payment.provider === "mercadopago" && (order.status === "pending" || order.status === "expired")) {
    order = await syncPaymentStatus(order);
  }

  // E-mail que falhou antes (Resend fora, função morta no meio): tenta de novo.
  if (order.status === "paid" && !order.emailSentAt) {
    const paid = order;
    after(() => ensureTicketsEmailed(paid));
  }

  return Response.json(
    { status: order.status, paidAt: order.paidAt, expiresAt: order.expiresAt },
    { headers: NO_STORE },
  );
}
