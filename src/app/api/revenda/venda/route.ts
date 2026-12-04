import { z } from "zod";
import { getStore } from "@/lib/db";
import { onlyDigits } from "@/lib/format";
import { MAX_PER_OFFLINE_SALE, offlineLine, PARTNER_TOKEN_RE } from "@/lib/partners";
import { clientIp, rateLimit } from "@/lib/rate-limit";

const NO_STORE = { "Cache-Control": "no-store" };
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

const SaleSchema = z.object({
  token: z.string().regex(PARTNER_TOKEN_RE),
  buyerName: z
    .preprocess((v) => str(v).trim().replace(/\s+/g, " "), z.string())
    .pipe(z.string().min(2, { error: "Informe o nome de quem vai entrar." }).max(80, { error: "Nome muito longo." })),
  buyerPhone: z.preprocess(
    (v) => onlyDigits(str(v)),
    z.string().refine((v) => v === "" || /^\d{10,11}$/.test(v), { error: "WhatsApp inválido. Use DDD + número." }),
  ),
  quantity: z.coerce
    .number({ error: "Escolha a quantidade." })
    .int()
    .min(1, { error: "Escolha pelo menos 1 ingresso." })
    .max(MAX_PER_OFFLINE_SALE, { error: `Máximo de ${MAX_PER_OFFLINE_SALE} por venda.` }),
  /** Preço que o revendedor viu na tela: se a tabela virou nesse meio-tempo, a venda é recusada. */
  expectedUnitPriceCents: z.coerce.number().int().min(0),
});

/**
 * POST /api/revenda/venda → 201 {orderId, code, totalCents, tickets:[{id, code}]}
 *   | 400 validation | 403 inactive | 404 | 409 quota_exceeded/price_changed/sales_closed | 429
 * Acesso pelo token secreto do link do parceiro (não usa a sessão do painel).
 */
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const parsed = SaleSchema.safeParse(body ?? {});
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) fields[String(issue.path[0] ?? "form")] ??= issue.message;
    if (fields.token) return Response.json({ error: "not_found" }, { status: 404, headers: NO_STORE });
    return Response.json({ error: "validation", fields }, { status: 400, headers: NO_STORE });
  }
  const { token, buyerName, buyerPhone, quantity, expectedUnitPriceCents } = parsed.data;

  const limit = rateLimit(`revenda:${clientIp(request)}`, { limit: 60, windowMs: 10 * 60_000 });
  if (!limit.ok) {
    return Response.json(
      { error: "rate_limited" },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  const store = getStore();
  const partner = await store.getPartnerByToken(token);
  if (!partner) return Response.json({ error: "not_found" }, { status: 404, headers: NO_STORE });
  if (!partner.active) return Response.json({ error: "inactive" }, { status: 403, headers: NO_STORE });

  const line = offlineLine(partner.kind, quantity);
  if (!line) return Response.json({ error: "sales_closed" }, { status: 409, headers: NO_STORE });
  if (line.unitPriceCents !== expectedUnitPriceCents) {
    return Response.json(
      { error: "price_changed", unitPriceCents: line.unitPriceCents, lotName: line.lotName },
      { status: 409, headers: NO_STORE },
    );
  }

  const result = await store.createOfflineSale({
    partnerId: partner.id,
    buyerName,
    buyerPhone,
    quantity,
    unitPriceCents: line.unitPriceCents,
    lotName: line.lotName,
  });
  if ("error" in result) {
    const status = result.error === "partner_not_found" ? 404 : result.error === "inactive" ? 403 : 409;
    return Response.json(result, { status, headers: NO_STORE });
  }
  return Response.json(
    {
      orderId: result.order.id,
      code: result.order.code,
      totalCents: result.order.totalCents,
      tickets: result.tickets.map((t) => ({ id: t.id, code: t.code })),
    },
    { status: 201, headers: NO_STORE },
  );
}
