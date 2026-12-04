import "server-only";
import { Resend, type Attachment } from "resend";
import { env } from "@/lib/env";
import { renderTicketsEmail } from "@/lib/email-template";
import { ticketQrPngBuffer } from "@/lib/tickets/render";
import type { Order, Ticket } from "@/lib/types";

/**
 * Envio do e-mail com os ingressos.
 * Com RESEND_API_KEY → envia via Resend (QR como anexo inline "cid:").
 * Sem chave → apenas loga um resumo (sem CPF) no console.
 * Lança erro em falha — quem chama (orders/service) decide não propagar.
 */

let resend: Resend | null = null;
function client(apiKey: string): Resend {
  resend ??= new Resend(apiKey);
  return resend;
}

const cidFor = (t: Ticket) => `qr-${t.id}`;

export async function sendTicketsEmail(order: Order, tickets: Ticket[]): Promise<void> {
  const active = tickets.filter((t) => t.status !== "cancelled");
  if (active.length === 0) return;

  const apiKey = env.resendApiKey();
  if (!apiKey) {
    const { subject } = renderTicketsEmail({ order, tickets: active, qrCid: () => null });
    console.info(
      `[email:dev] Para: ${order.buyer.email} | "${subject}" | ${active.length} ingresso(s): ${active
        .map((t) => t.code)
        .join(", ")}`,
    );
    return;
  }

  const attachments: Attachment[] = await Promise.all(
    active.map(async (t) => ({
      filename: `ingresso-${t.code}.png`,
      content: await ticketQrPngBuffer(t.id),
      contentType: "image/png",
      contentId: cidFor(t),
    })),
  );

  const { subject, html, text } = renderTicketsEmail({ order, tickets: active, qrCid: cidFor });
  const { error } = await client(apiKey).emails.send(
    {
      from: env.emailFrom(),
      to: [order.buyer.email],
      subject,
      html,
      text,
      attachments,
      tags: [{ name: "category", value: "tickets" }],
    },
    // Evita e-mail duplicado se o mesmo pedido for confirmado em paralelo/retry.
    { idempotencyKey: `tickets-${order.id}` },
  );
  if (error) throw new Error(`Resend: ${error.name ?? "erro"} — ${error.message}`);
}
