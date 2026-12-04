import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

/**
 * Formato do conteúdo do QR Code do ingresso:
 *   MT1.<ticketId>.<assinatura>
 * assinatura = HMAC-SHA256(TICKET_SIGNING_SECRET, "MT1." + ticketId), base64url, 22 chars.
 *
 * O QR não contém dados pessoais. Um QR falsificado/alterado falha na
 * assinatura antes mesmo de consultar o banco. O "já usado" é garantido
 * pelo check-in atômico no banco.
 */
const PREFIX = "MT1";

function sign(ticketId: string): string {
  return createHmac("sha256", env.ticketSigningSecret())
    .update(`${PREFIX}.${ticketId}`)
    .digest("base64url")
    .slice(0, 22);
}

export function buildTicketQrPayload(ticketId: string): string {
  return `${PREFIX}.${ticketId}.${sign(ticketId)}`;
}

export function parseTicketQrPayload(
  raw: string,
): { ok: true; ticketId: string } | { ok: false; reason: "format" | "signature" } {
  const parts = raw.trim().split(".");
  if (parts.length !== 3 || parts[0] !== PREFIX) return { ok: false, reason: "format" };
  const [, ticketId, sig] = parts;
  if (!/^[0-9a-f-]{36}$/i.test(ticketId)) return { ok: false, reason: "format" };
  const expected = Buffer.from(sign(ticketId));
  const got = Buffer.from(sig);
  if (expected.length !== got.length || !timingSafeEqual(expected, got)) {
    return { ok: false, reason: "signature" };
  }
  return { ok: true, ticketId };
}
