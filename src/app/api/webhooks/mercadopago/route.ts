import { createHmac, timingSafeEqual } from "node:crypto";
import { env, hasMercadoPago } from "@/lib/env";
import { handlePaymentNotification } from "@/lib/orders/service";
import { getProviderFor } from "@/lib/payments";

/**
 * POST /api/webhooks/mercadopago
 *
 * Aceita os dois formatos do Mercado Pago:
 *  - Webhooks:  ?type=payment&data.id=123  (+ corpo {type, action, data:{id}})
 *  - IPN legado: ?topic=payment&id=123
 *
 * Segurança: se MERCADOPAGO_WEBHOOK_SECRET existe, valida x-signature
 * (HMAC-SHA256 do manifest "id:<data.id>;request-id:<x-request-id>;ts:<ts>;").
 * Em QUALQUER caso o pagamento é re-buscado na API do MP — o corpo nunca é confiável.
 *
 * Respostas: 200 para eventos processados/ignorados (MP para de reenviar),
 * 401 assinatura inválida, 500 falha temporária (MP reenvia depois).
 */

type NotificationBody = {
  type?: string;
  topic?: string;
  action?: string;
  data?: { id?: string | number };
  resource?: string;
};

function ok(extra: Record<string, unknown> = {}) {
  return Response.json({ received: true, ...extra }, { status: 200 });
}

function parseSignatureHeader(header: string): { ts?: string; v1?: string } {
  const out: { ts?: string; v1?: string } = {};
  for (const part of header.split(",")) {
    const [k, ...rest] = part.split("=");
    const key = k?.trim();
    const value = rest.join("=").trim();
    if (key === "ts") out.ts = value;
    else if (key === "v1") out.v1 = value;
  }
  return out;
}

/** Conforme docs do MP: partes ausentes são omitidas; data.id alfanumérico vai em minúsculas. */
function verifyMercadoPagoSignature(opts: {
  secret: string;
  xSignature: string;
  xRequestId: string | null;
  dataId: string | null;
}): boolean {
  const { ts, v1 } = parseSignatureHeader(opts.xSignature);
  if (!ts || !v1) return false;
  const id = opts.dataId && /^[a-z0-9]+$/i.test(opts.dataId) ? opts.dataId.toLowerCase() : opts.dataId;
  let manifest = "";
  if (id) manifest += `id:${id};`;
  if (opts.xRequestId) manifest += `request-id:${opts.xRequestId};`;
  manifest += `ts:${ts};`;
  const expected = Buffer.from(createHmac("sha256", opts.secret).update(manifest).digest("hex"));
  const got = Buffer.from(v1.toLowerCase());
  return expected.length === got.length && timingSafeEqual(expected, got);
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const raw = await request.text().catch(() => "");
  let body: NotificationBody = {};
  try {
    body = raw ? (JSON.parse(raw) as NotificationBody) : {};
  } catch {
    body = {};
  }

  const queryDataId = url.searchParams.get("data.id");
  const isLegacy = !queryDataId && url.searchParams.has("topic");
  const type = url.searchParams.get("type") ?? url.searchParams.get("topic") ?? body.type ?? body.topic ?? "";
  const bodyId = body.data?.id != null ? String(body.data.id) : null;
  const paymentId = queryDataId ?? url.searchParams.get("id") ?? bodyId;

  // ---- assinatura ----
  const secret = env.mercadoPagoWebhookSecret();
  const xSignature = request.headers.get("x-signature");
  if (secret) {
    if (xSignature) {
      const valid = verifyMercadoPagoSignature({
        secret,
        xSignature,
        xRequestId: request.headers.get("x-request-id"),
        dataId: queryDataId ?? bodyId,
      });
      if (!valid) return Response.json({ error: "invalid_signature" }, { status: 401 });
    } else if (!isLegacy) {
      // Webhooks novos sempre vêm assinados. IPN legado não tem assinatura,
      // mas é seguro porque o pagamento é re-buscado na API do MP abaixo.
      return Response.json({ error: "invalid_signature" }, { status: 401 });
    }
  }

  if (type !== "payment" || !paymentId || !/^\d+$/.test(paymentId)) return ok({ ignored: true });
  if (!hasMercadoPago()) return ok({ ignored: true });
  const provider = getProviderFor("mercadopago");
  if (!provider) return ok({ ignored: true });

  try {
    const result = await handlePaymentNotification(paymentId, provider);
    return ok(result.handled ? { status: result.status } : { ignored: true });
  } catch (err) {
    console.error(
      `[webhook/mercadopago] falha ao processar pagamento ${paymentId}:`,
      err instanceof Error ? err.message : "erro desconhecido",
    );
    return Response.json({ error: "temporary_failure" }, { status: 500 });
  }
}
