import { z } from "zod";
import { getStore } from "@/lib/db";
import { isValidCpf, onlyDigits } from "@/lib/format";
import { clientIp, rateLimit } from "@/lib/rate-limit";

const NO_STORE = { "Cache-Control": "no-store" };

const Body = z.object({
  email: z.preprocess(
    (v) => (typeof v === "string" ? v.trim().toLowerCase() : ""),
    z.email({ error: "E-mail inválido." }),
  ),
  cpf: z.preprocess(
    (v) => (typeof v === "string" ? onlyDigits(v) : ""),
    z.string().refine(isValidCpf, { error: "CPF inválido." }),
  ),
});

/**
 * POST /api/tickets/lookup { email, cpf } → { orders: [...] }
 * Só pedidos PAGOS em que e-mail E CPF batem. Rate-limited contra enumeração.
 */
export async function POST(request: Request) {
  const limit = rateLimit(`lookup:${clientIp(request)}`, { limit: 10, windowMs: 10 * 60_000 });
  if (!limit.ok) {
    return Response.json(
      { error: "rate_limited" },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  const parsed = Body.safeParse((await request.json().catch(() => null)) ?? {});
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) fields[String(issue.path[0] ?? "form")] ??= issue.message;
    return Response.json({ error: "validation", fields }, { status: 400, headers: NO_STORE });
  }

  const orders = await getStore().findPaidOrders(parsed.data.email, parsed.data.cpf);
  return Response.json(
    {
      orders: orders
        .filter((o) => o.status === "paid")
        .map((o) => ({
          id: o.id,
          code: o.code,
          quantity: o.quantity,
          totalCents: o.totalCents,
          createdAt: o.createdAt,
        })),
    },
    { headers: NO_STORE },
  );
}
