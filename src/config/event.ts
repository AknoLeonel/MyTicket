/**
 * Configuração central do evento.
 * Tudo que é "dado do show" (nome, data, local, atrações, lotes) fica aqui.
 * Edite este arquivo para trocar informações sem mexer no resto do sistema.
 *
 * Valores monetários SEMPRE em centavos (2500 = R$ 25,00).
 */

export type Lot = {
  /** Identificador estável, gravado no ingresso. */
  id: string;
  name: string;
  /** Preço unitário em centavos. */
  priceCents: number;
  /** Quantidade de ingressos deste lote. */
  quantity: number;
};

export type Artist = {
  name: string;
  /** Linha curta exibida abaixo do nome (estilo, hit, etc). */
  tagline: string;
  /** Atração principal ganha destaque visual. */
  headliner?: boolean;
  /** Caminho opcional em /public (ex: "/artists/rdez.jpg"). Sem foto = card tipográfico. */
  image?: string;
  instagram?: string;
  /** false = nome provisório ("Convidado 2"): não aparece no line-up nem no SEO. Padrão: confirmado. */
  confirmed?: boolean;
};

export const EVENT = {
  id: "formosa-fest-2027",
  slug: "formosa-fest",
  name: "Formosa Fest",
  edition: "2027",
  tagline: "A maior noite de música de Formosa do Rio Preto",
  description:
    "Uma noite inteira de show ao vivo em Formosa do Rio Preto com RDEZ e convidados. Garanta seu ingresso online com PIX, receba o QR Code na hora e entre sem fila.",
  /** Data/hora de início em ISO com fuso de Brasília (-03:00). TODO: confirmar data real. */
  startsAt: "2027-01-23T22:00:00-03:00",
  /** Abertura dos portões. */
  doorsOpenAt: "2027-01-23T20:00:00-03:00",
  endsAt: "2027-01-24T04:00:00-03:00",
  minAge: 16,
  venue: {
    name: "Parque de Exposições", // TODO: confirmar local
    address: "Formosa do Rio Preto",
    city: "Formosa do Rio Preto",
    state: "BA",
    postalCode: "47990-000",
    country: "BR",
    mapsUrl: "https://maps.google.com/?q=Formosa+do+Rio+Preto+BA",
  },
  organizer: {
    name: "MyTicket",
    instagram: "", // TODO: URL do perfil oficial (vazio = link escondido)
    whatsapp: "", // ex: "5577999999999"
    email: "contato@myticket.com.br",
  },
  artists: [
    { name: "RDEZ", tagline: "Atração principal", headliner: true },
    // TODO(organizador): troque pelos nomes reais e remova `confirmed: false`.
    { name: "Convidado 2", tagline: "Em breve", confirmed: false },
    { name: "Convidado 3", tagline: "Em breve", confirmed: false },
    { name: "DJ Convidado", tagline: "Abertura e intervalos", confirmed: false },
  ] satisfies Artist[],
  /**
   * Lotes em ordem. A virada é automática: os primeiros 100 ingressos
   * vendidos saem a R$ 25 e o restante a R$ 35.
   */
  lots: [
    { id: "lote-1", name: "1º Lote", priceCents: 2500, quantity: 100 },
    { id: "lote-2", name: "2º Lote", priceCents: 3500, quantity: 900 },
  ] satisfies Lot[],
  /** Máximo de ingressos por pedido. */
  maxPerOrder: 6,
  /** Minutos que um pedido PIX segura os ingressos antes de expirar. */
  reservationMinutes: 30,
} as const;

export const TOTAL_CAPACITY = EVENT.lots.reduce((sum, l) => sum + l.quantity, 0);

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"
).replace(/\/$/, "");
