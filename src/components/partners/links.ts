import { EVENT } from "@/config/event";
import { formatDateShort } from "@/lib/format";

/** Link wa.me (com número, se houver) já com a mensagem. Número só com dígitos, com DDD. */
export function whatsappHref(text: string, phoneDigits?: string): string {
  const to = phoneDigits && /^\d{10,11}$/.test(phoneDigits) ? `55${phoneDigits}` : "";
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}

/** Mensagem que o revendedor manda para o comprador com o link dos ingressos. */
export function ticketMessage(orderUrl: string, quantity: number): string {
  const what = quantity === 1 ? "Seu ingresso" : `Seus ${quantity} ingressos`;
  return (
    `${what} do ${EVENT.name} ${EVENT.edition} (${formatDateShort(EVENT.startsAt).replace(".", "")}, ${EVENT.venue.name}) ` +
    `estão aqui: ${orderUrl}\nMostre o QR Code na portaria. Cada QR vale uma entrada.`
  );
}

/** Mensagem que a organização manda para o parceiro com o link de acesso. */
export function partnerInviteMessage(name: string, kind: "revendedor" | "patrocinador", accessUrl: string): string {
  const what =
    kind === "revendedor"
      ? "Este é o seu link para vender ingressos em dinheiro"
      : "Este é o seu link para emitir suas cortesias";
  return `Olá, ${name}! ${what} do ${EVENT.name} ${EVENT.edition}:\n${accessUrl}\nNão compartilhe: quem tiver o link consegue emitir ingressos no seu nome.`;
}
