import { z } from "zod";
import { getStore } from "@/lib/db";
import { isDemoMode } from "@/lib/env";
import { confirmPaid } from "@/lib/orders/service";
import { mockPaymentId } from "@/lib/payments/mock";

const Body = z.object({ orderId: z.uuid() });

/** POST /api/dev/simulate-payment { orderId } — só existe em MODO DEMO. */
export async function POST(request: Request) {
  if (!isDemoMode()) return Response.json({ error: "not_found" }, { status: 404 });

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "validation" }, { status: 400 });

  const order = await getStore().getOrder(parsed.data.orderId);
  if (!order || order.payment.provider !== "mock") {
    return Response.json({ error: "not_found" }, { status: 404 });
  }
  if (order.status === "cancelled") return Response.json({ error: "order_cancelled" }, { status: 409 });

  await confirmPaid(order.id, order.payment.paymentId ?? mockPaymentId(order.id));
  return Response.json({ ok: true });
}
