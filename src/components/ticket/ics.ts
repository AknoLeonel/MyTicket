import { EVENT } from "@/config/event";

/** ISO → "20270124T010000Z" (UTC, formato iCalendar). */
function toIcsDate(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** Escapa texto conforme RFC 5545 (vírgula, ponto e vírgula, quebra de linha). */
function esc(v: string): string {
  return v.replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\n/g, "\\n");
}

/** Gera o conteúdo .ics do evento (lado do cliente). */
export function buildEventIcs(ticketUrl?: string): string {
  const v = EVENT.venue;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//MyTicket//Ingressos//PT-BR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${EVENT.id}@myticket`,
    `DTSTAMP:${toIcsDate(new Date().toISOString())}`,
    `DTSTART:${toIcsDate(EVENT.doorsOpenAt)}`,
    `DTEND:${toIcsDate(EVENT.endsAt)}`,
    `SUMMARY:${esc(`${EVENT.name} ${EVENT.edition}`)}`,
    `DESCRIPTION:${esc(
      `${EVENT.tagline}.\nLeve seu ingresso com QR Code e documento com foto.${ticketUrl ? `\nIngresso: ${ticketUrl}` : ""}`,
    )}`,
    `LOCATION:${esc(`${v.name}, ${v.address} - ${v.state}`)}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT3H",
    "ACTION:DISPLAY",
    `DESCRIPTION:${esc(`Hoje tem ${EVENT.name}! Separe seu ingresso.`)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.join("\r\n");
}

export function icsDataUrl(ticketUrl?: string): string {
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(buildEventIcs(ticketUrl))}`;
}
