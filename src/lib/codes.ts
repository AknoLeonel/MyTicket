import { EVENT } from "@/config/event";

/**
 * Geração de identificadores.
 *
 * - uuid (crypto.randomUUID) para ids internos — o id do pedido é usado como
 *   "token de acesso" da página /pedido/[id], então precisa ser imprevisível.
 * - Códigos curtos legíveis para suporte/portaria, com alfabeto sem caracteres
 *   ambíguos (sem 0/O, 1/I/L): fácil de ditar por telefone ou digitar na porta.
 *
 * Usa apenas Web Crypto (globalThis.crypto) → funciona no Node e no browser.
 */

/** 31 símbolos: 2-9 + A-Z sem I, L, O. */
export const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/** Sorteia `length` símbolos do alfabeto com amostragem por rejeição (sem viés de módulo). */
export function randomCode(length: number, alphabet: string = CODE_ALPHABET): string {
  const n = alphabet.length;
  // Maior múltiplo de n que cabe em um byte: bytes acima disso são descartados.
  const limit = 256 - (256 % n);
  let out = "";
  while (out.length < length) {
    const bytes = new Uint8Array(length * 2);
    globalThis.crypto.getRandomValues(bytes);
    for (const b of bytes) {
      if (b >= limit) continue;
      out += alphabet[b % n];
      if (out.length === length) break;
    }
  }
  return out;
}

/** Iniciais do nome do evento ("Forró Eletrônico" → "FE"). */
export const ORDER_CODE_PREFIX =
  EVENT.name
    .split(/\s+/)
    .map((w) => w.normalize("NFD").replace(/[^A-Za-z]/g, "").charAt(0))
    .join("")
    .toUpperCase() || "MT";

/** Código do pedido, ex: "FF-7K2Q9". */
export function orderCode(): string {
  return `${ORDER_CODE_PREFIX}-${randomCode(5)}`;
}

/** Código do ingresso, ex: "A3F9-2KQ7" (31^8 ≈ 8,5×10^11 combinações). */
export function ticketCode(): string {
  return `${randomCode(4)}-${randomCode(4)}`;
}

/**
 * Normaliza um código de ingresso digitado pela portaria:
 * " a3f9 2kq7 " / "a3f92kq7" → "A3F9-2KQ7". Retorna null se não tiver 8 símbolos.
 */
export function normalizeTicketCode(raw: string): string | null {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean.length !== 8) return null;
  return `${clean.slice(0, 4)}-${clean.slice(4)}`;
}

export function uuid(): string {
  return globalThis.crypto.randomUUID();
}
