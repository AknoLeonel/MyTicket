import { NextResponse } from "next/server";
import { z } from "zod";
import { getStaffSessionFromRequest } from "@/lib/auth";
import { getStore } from "@/lib/db";
import { redactCpf } from "@/lib/format";
import { parseTicketQrPayload } from "@/lib/tickets/qr";
import type { CheckInResult } from "@/lib/types";

const Body = z
  .object({
    payload: z.string().trim().min(1).max(300).optional(),
    code: z.string().trim().min(1).max(40).optional(),
  })
  .refine((b) => Boolean(b.payload || b.code), { message: "payload ou code obrigatório" });

/** Nunca devolve o CPF completo para o leitor. */
function redact(result: CheckInResult): CheckInResult {
  if (result.status === "ok" || result.status === "already_used") {
    return {
      ...result,
      order: { ...result.order, buyer: { ...result.order.buyer, cpf: redactCpf(result.order.buyer.cpf) } },
    };
  }
  return result;
}

/** Variações aceitas do código curto digitado na portaria (ex: "a3f92kq7" → "A3F9-2KQ7"). */
function codeCandidates(raw: string): string[] {
  const up = raw.toUpperCase().replace(/\s+/g, "");
  const out = [up];
  const compact = up.replace(/[^A-Z0-9]/g, "");
  if (compact.length === 8) out.push(`${compact.slice(0, 4)}-${compact.slice(4)}`);
  if (compact !== up) out.push(compact);
  return [...new Set(out)];
}

function json(body: CheckInResult) {
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}

/**
 * POST /api/admin/checkin {payload?: string, code?: string} → CheckInResult (CPF mascarado)
 * O operador vem da sessão (nunca do corpo da requisição).
 */
export async function POST(req: Request) {
  // Portaria e painel podem validar entradas.
  const session = getStaffSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "validation" }, { status: 400 });

  const store = getStore();
  let ticketId: string | null = null;

  if (parsed.data.payload) {
    const qr = parseTicketQrPayload(parsed.data.payload);
    if (!qr.ok) return json({ status: "invalid_signature" });
    ticketId = qr.ticketId;
  } else if (parsed.data.code) {
    for (const candidate of codeCandidates(parsed.data.code)) {
      const t = await store.findTicketByCode(candidate);
      if (t) {
        ticketId = t.id;
        break;
      }
    }
  }
  if (!ticketId) return json({ status: "not_found" });

  const result = await store.checkIn(ticketId, session.operator);
  return json(redact(result));
}
