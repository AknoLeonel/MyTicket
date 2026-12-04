import { EVENT, SITE_URL } from "@/config/event";
import { formatBRL, formatDateLong, formatTime } from "@/lib/format";
import type { Order, Ticket } from "@/lib/types";

/**
 * E-mail com os ingressos. HTML "à moda antiga" (tabelas + estilos inline)
 * para funcionar em Gmail, Outlook, Apple Mail e webmails.
 *
 * O QR de cada ingresso vai como anexo INLINE (cid:) — imagens data: são
 * bloqueadas pelo Gmail/Outlook. Como alguns clientes escondem anexos inline,
 * cada ingresso também tem o botão "Ver meu ingresso" que abre a página com o QR.
 * Nenhum dado sensível (CPF) entra no e-mail.
 */

const C = {
  night: "#13042a",
  grape: "#2a0b52",
  plum: "#4a1590",
  violet: "#8b3dff",
  lilac: "#d6c2ff",
  pink: "#ff5fc8",
  cream: "#fff6fd",
};

const FONT = "'Helvetica Neue',Helvetica,Arial,sans-serif";
const MONO = "'Courier New',Courier,monospace";

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function ticketUrl(ticketId: string): string {
  return `${SITE_URL}/ingresso/${ticketId}`;
}

export function orderUrl(orderId: string): string {
  return `${SITE_URL}/pedido/${orderId}`;
}

const pill = (bg: string, label: string) =>
  `<span style="display:inline-block;background:${bg};color:${C.night};font-family:${FONT};font-size:11px;font-weight:800;letter-spacing:1px;text-transform:uppercase;padding:5px 12px;border-radius:999px;">${label}</span>`;

const label = (text: string) =>
  `<td style="font-family:${FONT};font-size:11px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;color:${C.pink};padding-bottom:4px;">${text}</td>`;

export type TicketsEmailInput = {
  order: Order;
  tickets: Ticket[];
  /** Content-ID do PNG do QR de cada ingresso (null = sem imagem inline). */
  qrCid: (ticket: Ticket) => string | null;
};

export function renderTicketsEmail({ order, tickets, qrCid }: TicketsEmailInput): {
  subject: string;
  html: string;
  text: string;
} {
  const eventTitle = `${EVENT.name} ${EVENT.edition}`;
  const firstName = order.buyer.name.trim().split(/\s+/)[0] ?? "";
  const date = formatDateLong(EVENT.startsAt);
  const doors = formatTime(EVENT.doorsOpenAt);
  const start = formatTime(EVENT.startsAt);
  const venue = `${EVENT.venue.name} · ${EVENT.venue.city} - ${EVENT.venue.state}`;
  const n = tickets.length;
  const plural = n === 1 ? "ingresso" : "ingressos";
  const subject = `Seus ${plural} para o ${eventTitle} (pedido ${order.code})`;
  const preheader = `Pagamento confirmado! ${n} ${plural} com QR Code para ${date}.`;
  const ready = n === 1 ? "seu ingresso está pronto" : `seus ${n} ingressos estão prontos`;

  const ticketBlocks = tickets
    .map((t, i) => {
      const cid = qrCid(t);
      const qr = cid
        ? `<img src="cid:${esc(cid)}" width="220" height="220" alt="QR Code do ingresso ${esc(t.code)}" style="display:block;width:220px;height:220px;border:0;border-radius:12px;background:#ffffff;" />`
        : "";
      return `
      <tr><td style="padding:0 0 20px 0;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.cream}" style="background:${C.cream};border-radius:20px;">
          <tr><td style="padding:20px 20px 4px 20px;">${pill(C.pink, `Ingresso ${i + 1} de ${n}`)} ${pill(C.lilac, esc(t.lotName))}</td></tr>
          <tr><td align="center" style="padding:16px 20px 8px 20px;">${qr}</td></tr>
          <tr><td align="center" style="padding:4px 20px 0 20px;font-family:${MONO};font-size:22px;font-weight:700;letter-spacing:3px;color:${C.night};">${esc(t.code)}</td></tr>
          <tr><td align="center" style="padding:4px 20px 0 20px;font-family:${FONT};font-size:14px;color:${C.plum};">${esc(t.holderName)}</td></tr>
          <tr><td align="center" style="padding:16px 20px 22px 20px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
              <td align="center" bgcolor="${C.violet}" style="border-radius:999px;">
                <a href="${esc(ticketUrl(t.id))}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:15px;font-weight:800;color:#ffffff;text-decoration:none;border-radius:999px;">Ver meu ingresso</a>
              </td>
            </tr></table>
          </td></tr>
        </table>
      </td></tr>`;
    })
    .join("");

  const linesRows = order.lines
    .map(
      (l) => `<tr>
        <td style="padding:4px 0;font-family:${FONT};font-size:14px;color:${C.lilac};">${l.quantity}× ${esc(l.lotName)}</td>
        <td align="right" style="padding:4px 0;font-family:${FONT};font-size:14px;color:${C.lilac};">${formatBRL(l.unitPriceCents * l.quantity)}</td>
      </tr>`,
    )
    .join("");

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="color-scheme" content="dark light" />
<meta name="supported-color-schemes" content="dark light" />
<title>${esc(subject)}</title>
</head>
<body style="margin:0;padding:0;background:${C.night};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.night};">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.night}" style="background:${C.night};">
  <tr><td align="center" style="padding:24px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
      <tr><td bgcolor="${C.plum}" style="background:${C.plum};background-image:linear-gradient(160deg,${C.violet} 0%,${C.plum} 55%,${C.grape} 100%);border-radius:28px 28px 0 0;padding:28px 24px 24px 24px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td style="font-family:${FONT};font-size:13px;font-weight:900;letter-spacing:2px;color:${C.cream};text-transform:uppercase;">My<span style="color:${C.pink};">Ticket</span></td>
            <td align="right">${pill(C.pink, "&#10022; Pago")}</td>
          </tr>
          <tr><td colspan="2" style="padding-top:26px;font-family:${FONT};font-size:34px;line-height:36px;font-weight:900;letter-spacing:-0.5px;color:${C.cream};text-transform:uppercase;">${esc(EVENT.name)}<br /><span style="color:${C.pink};">${esc(EVENT.edition)}</span></td></tr>
          <tr><td colspan="2" style="padding-top:12px;font-family:${FONT};font-size:16px;line-height:24px;color:${C.cream};">Oi, ${esc(firstName)}! Seu pagamento foi confirmado e ${ready}.</td></tr>
        </table>
      </td></tr>
      <tr><td bgcolor="${C.grape}" style="background:${C.grape};padding:20px 24px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr>${label("Quando")}</tr>
          <tr><td style="font-family:${FONT};font-size:15px;line-height:22px;color:${C.cream};padding-bottom:14px;">${esc(date)}<br />Portões ${esc(doors)} · Show ${esc(start)}</td></tr>
          <tr>${label("Onde")}</tr>
          <tr><td style="font-family:${FONT};font-size:15px;line-height:22px;color:${C.cream};"><a href="${esc(EVENT.venue.mapsUrl)}" target="_blank" style="color:${C.cream};text-decoration:underline;">${esc(venue)}</a></td></tr>
        </table>
      </td></tr>
      <tr><td bgcolor="${C.grape}" style="background:${C.grape};padding:4px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${ticketBlocks}</table>
      </td></tr>
      <tr><td bgcolor="${C.grape}" style="background:${C.grape};padding:0 24px 20px 24px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ${C.plum};">
          <tr><td colspan="2" style="padding:14px 0 6px 0;font-family:${FONT};font-size:11px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;color:${C.pink};">Pedido ${esc(order.code)}</td></tr>
          ${linesRows}
          <tr>
            <td style="padding:8px 0 0 0;font-family:${FONT};font-size:16px;font-weight:800;color:${C.cream};">Total pago</td>
            <td align="right" style="padding:8px 0 0 0;font-family:${FONT};font-size:16px;font-weight:800;color:${C.cream};">${formatBRL(order.totalCents)}</td>
          </tr>
        </table>
      </td></tr>
      <tr><td bgcolor="${C.grape}" style="background:${C.grape};border-radius:0 0 28px 28px;padding:0 24px 26px 24px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.plum}" style="background:${C.plum};border-radius:16px;">
          <tr><td style="padding:16px 18px;font-family:${FONT};font-size:14px;line-height:21px;color:${C.cream};">
            <strong>Na portaria:</strong> mostre o QR Code no celular (com o brilho no máximo) ou impresso. Cada QR vale uma entrada e só pode ser lido uma vez — não poste nas redes.<br />
            Classificação: ${EVENT.minAge}+ (leve documento com foto).<br />
            <a href="${esc(orderUrl(order.id))}" target="_blank" style="color:${C.pink};font-weight:700;">Ver pedido completo</a> · <a href="${esc(`${SITE_URL}/meus-ingressos`)}" target="_blank" style="color:${C.pink};font-weight:700;">Meus ingressos</a>
          </td></tr>
        </table>
      </td></tr>
      <tr><td align="center" style="padding:20px 12px 0 12px;font-family:${FONT};font-size:12px;line-height:18px;color:${C.lilac};">
        ${esc(EVENT.organizer.name)} · Dúvidas? WhatsApp <a href="https://wa.me/${esc(EVENT.organizer.contacts[0].whatsapp)}" style="color:${C.lilac};">${esc(EVENT.organizer.contacts[0].display)}</a><br />
        Você recebeu este e-mail porque comprou ingressos em ${esc(SITE_URL.replace(/^https?:\/\//, ""))}.
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;

  const text = [
    `${eventTitle} — pagamento confirmado!`,
    "",
    `Oi, ${firstName}! Seu pagamento foi confirmado e ${ready}.`,
    "",
    `Quando: ${date} · Portões ${doors} · Show ${start}`,
    `Onde: ${venue}`,
    "",
    ...tickets.map(
      (t, i) => `Ingresso ${i + 1}/${n} — ${t.code} (${t.lotName}) — ${t.holderName}\n  QR Code: ${ticketUrl(t.id)}`,
    ),
    "",
    `Pedido ${order.code} · Total pago: ${formatBRL(order.totalCents)}`,
    `Ver pedido: ${orderUrl(order.id)}`,
    "",
    "Na portaria, mostre o QR Code no celular ou impresso. Cada QR vale uma entrada e só pode ser lido uma vez.",
    `Classificação: ${EVENT.minAge}+ (leve documento com foto).`,
    "",
    `${EVENT.organizer.name} · WhatsApp ${EVENT.organizer.contacts[0].display}`,
  ].join("\n");

  return { subject, html, text };
}
