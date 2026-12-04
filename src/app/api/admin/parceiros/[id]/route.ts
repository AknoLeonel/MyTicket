import { z } from "zod";
import { getAdminSessionFromRequest } from "@/lib/auth";
import { getStore } from "@/lib/db";
import { parseReais } from "@/lib/format";
import { MAX_QUOTA, partnerAccessToken } from "@/lib/partners";

const NO_STORE = { "Cache-Control": "no-store" };

const ActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("toggle"), active: z.boolean() }),
  z.object({ action: z.literal("rotate") }),
  z.object({ action: z.literal("quota"), quota: z.coerce.number().int().min(0).max(MAX_QUOTA) }),
  z.object({ action: z.literal("payment"), amount: z.string().max(20), note: z.string().max(200).default("") }),
  z.object({ action: z.literal("cancel_sale"), orderId: z.uuid() }),
]);

/**
 * POST /api/admin/parceiros/[id] {action, ...}
 *  - toggle {active}      liga/desliga o acesso do parceiro
 *  - rotate               gera um link novo (o antigo para de funcionar)
 *  - quota {quota}        muda a cota (não pode ficar abaixo do já emitido)
 *  - payment {amount, note}  registra repasse em dinheiro (negativo = correção)
 *  - cancel_sale {orderId}   cancela uma venda do parceiro (QRs deixam de valer)
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = getAdminSessionFromRequest(req);
  if (!session) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  const parsed = ActionSchema.safeParse((await req.json().catch(() => null)) ?? {});
  if (!parsed.success) return Response.json({ error: "validation" }, { status: 400, headers: NO_STORE });

  const store = getStore();
  const summary = await store.getPartnerSummary(id);
  if (!summary) return Response.json({ error: "not_found" }, { status: 404, headers: NO_STORE });
  const body = parsed.data;

  switch (body.action) {
    case "toggle":
      await store.updatePartner(id, { active: body.active });
      break;
    case "rotate":
      await store.updatePartner(id, { accessToken: partnerAccessToken() });
      break;
    case "quota":
      if (body.quota < summary.issued) {
        return Response.json(
          { error: "below_issued", message: `Já foram emitidos ${summary.issued}. A cota não pode ser menor.` },
          { status: 409, headers: NO_STORE },
        );
      }
      await store.updatePartner(id, { quota: body.quota });
      break;
    case "payment": {
      const cents = parseReais(body.amount);
      if (cents === null || cents === 0) {
        return Response.json({ error: "validation", message: "Valor inválido. Ex.: 150 ou 150,50" }, { status: 400, headers: NO_STORE });
      }
      await store.addPartnerPayment({ partnerId: id, amountCents: cents, note: body.note, createdBy: session.operator });
      break;
    }
    case "cancel_sale": {
      const order = await store.getOrder(body.orderId);
      if (!order || order.partnerId !== id) return Response.json({ error: "not_found" }, { status: 404, headers: NO_STORE });
      await store.cancelOrder(order.id);
      break;
    }
  }
  return Response.json({ ok: true }, { headers: NO_STORE });
}
