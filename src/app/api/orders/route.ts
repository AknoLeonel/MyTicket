import { z } from "zod";
import { EVENT } from "@/config/event";
import { salesEnabled } from "@/lib/env";
import { isValidCpf, onlyDigits } from "@/lib/format";
import { createOrderWithPayment, OrderServiceError } from "@/lib/orders/service";
import { clientIp, rateLimit } from "@/lib/rate-limit";

const NO_STORE = { "Cache-Control": "no-store" };

const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

const OrderSchema = z.object({
  name: z
    .preprocess((v) => str(v).trim().replace(/\s+/g, " "), z.string())
    .pipe(
      z
        .string()
        .min(3, { error: "Informe seu nome completo." })
        .max(80, { error: "Nome muito longo (máx. 80 caracteres)." })
        .refine((v) => v.split(" ").filter((p) => p.length > 0).length >= 2, {
          error: "Informe nome e sobrenome.",
        }),
    ),
  email: z.preprocess(
    (v) => str(v).trim().toLowerCase(),
    z.email({ error: "E-mail inválido." }).max(254, { error: "E-mail inválido." }),
  ),
  phone: z.preprocess(
    (v) => onlyDigits(str(v)),
    z.string().regex(/^\d{10,11}$/, { error: "Telefone inválido. Use DDD + número." }),
  ),
  cpf: z.preprocess(
    (v) => onlyDigits(str(v)),
    z.string().refine(isValidCpf, { error: "CPF inválido." }),
  ),
  quantity: z.coerce
    .number({ error: "Escolha a quantidade." })
    .int({ error: "Quantidade inválida." })
    .min(1, { error: "Escolha pelo menos 1 ingresso." })
    .max(EVENT.maxPerOrder, { error: `Máximo de ${EVENT.maxPerOrder} ingressos por pedido.` }),
});

/**
 * POST /api/orders → 201 {orderId} | 400 | 409 {error:"sold_out"|"insufficient", remaining}
 *   | 409 {error:"pending_exists", orderId:string|null} | 429 | 503
 */
export async function POST(request: Request) {
  if (!salesEnabled()) {
    return Response.json({ error: "sales_disabled" }, { status: 503, headers: NO_STORE });
  }

  const body: unknown = await request.json().catch(() => null);
  const parsed = OrderSchema.safeParse(body ?? {});
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      fields[key] ??= issue.message;
    }
    return Response.json({ error: "validation", fields }, { status: 400, headers: NO_STORE });
  }

  // Conta só tentativas válidas: erro de digitação não gasta o limite.
  const limit = rateLimit(`orders:${clientIp(request)}`, { limit: 8, windowMs: 10 * 60_000 });
  if (!limit.ok) {
    return Response.json(
      { error: "rate_limited" },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  const { quantity, ...buyer } = parsed.data;
  try {
    const result = await createOrderWithPayment({ buyer, quantity });
    if (!result.ok) {
      if (result.error === "pending_exists") {
        // Já há PIX pendente para este CPF/e-mail. orderId só vem se CPF E e-mail batem.
        return Response.json({ error: result.error, orderId: result.orderId }, { status: 409, headers: NO_STORE });
      }
      return Response.json({ error: result.error, remaining: result.remaining }, { status: 409, headers: NO_STORE });
    }
    return Response.json(
      { orderId: result.order.id, checkoutUrl: result.order.payment.checkoutUrl ?? undefined },
      { status: 201, headers: NO_STORE },
    );
  } catch (err) {
    const code = err instanceof OrderServiceError ? err.code : "internal";
    if (!(err instanceof OrderServiceError)) {
      console.error("[api/orders] erro inesperado:", err instanceof Error ? err.message : "desconhecido");
    }
    // 502 = provedor de pagamento falhou; o front mostra "tente novamente".
    return Response.json(
      { error: code === "payment_failed" ? "payment_failed" : "internal" },
      { status: code === "payment_failed" ? 502 : 500, headers: NO_STORE },
    );
  }
}
