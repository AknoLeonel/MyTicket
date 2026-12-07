/**
 * Configuração central do evento.
 * Tudo que é "dado do show" (nome, data, local, atrações, lotes) fica aqui.
 * Edite este arquivo para trocar informações sem mexer no resto do sistema.
 *
 * Valores monetários SEMPRE em centavos (3000 = R$ 30,00).
 * Datas em ISO com fuso da Bahia (-03:00).
 */

export type Lot = {
  /** Identificador estável, gravado no ingresso. Não troque depois de vender. */
  id: string;
  name: string;
  /** Preço unitário em centavos. */
  priceCents: number;
  /**
   * Quantidade máxima deste lote. Sem valor = sem limite próprio (vale só a
   * capacidade total do evento).
   */
  quantity?: number;
  /** Lote só vende a partir deste momento (ISO). Sem valor = desde já. */
  startsAt?: string;
  /** Lote para de vender neste momento (ISO, exclusivo). Sem valor = até o fim. */
  endsAt?: string;
};

export type Artist = {
  name: string;
  /** Linha curta exibida abaixo do nome (estilo, hit, etc). */
  tagline: string;
  /** Atração principal ganha destaque visual. */
  headliner?: boolean;
  /** Caminho opcional em /public (ex: "/artists/rdez.jpg"). Sem foto = card tipográfico. */
  image?: string;
  /** Logo (PNG claro, fundo transparente) exibido no lugar do nome em texto, com o tamanho do arquivo. */
  logo?: { src: string; width: number; height: number };
  instagram?: string;
  /** false = nome provisório ("Convidado 2"): não aparece no line-up nem no SEO. Padrão: confirmado. */
  confirmed?: boolean;
};

export type Contact = {
  /** Somente dígitos com DDI+DDD, ex: "5577999828813" (usado no link do WhatsApp). */
  whatsapp: string;
  /** Como exibir, ex: "(77) 99982-8813". */
  display: string;
};

/** Virada por data: uma semana antes sobe para R$ 40; no dia, R$ 50. */
const LAST_WEEK_AT = "2026-12-19T00:00:00-03:00";
const SHOW_DAY_AT = "2026-12-26T00:00:00-03:00";
/** Fim do show: vendas online encerram aqui. */
const EVENT_END_AT = "2026-12-27T04:00:00-03:00";

export const EVENT = {
  id: "forro-eletronico-2026",
  slug: "forro-eletronico",
  name: "Forró Eletrônico",
  edition: "2026",
  tagline: "A maior noite de forró de Formosa do Rio Preto",
  description:
    "Forró Eletrônico 2026 com RDEZ e DJ Ryan Andrade na Pousada Rancho Verde, em Formosa do Rio Preto (BA). Compre seu ingresso online, receba o QR Code na hora e entre sem fila.",
  /** Início da festa (arte oficial: "a partir das 20h30"). */
  startsAt: "2026-12-26T20:30:00-03:00",
  /** Abertura dos portões (confirmado pelo organizador). */
  doorsOpenAt: "2026-12-26T20:00:00-03:00",
  endsAt: EVENT_END_AT,
  minAge: 16,
  venue: {
    name: "Pousada Rancho Verde",
    address: "Av. da Matriz, 782 — Vila Projeto / Centro (ao lado do Parque de Vaquejada Major Leopoldo)",
    city: "Formosa do Rio Preto",
    state: "BA",
    postalCode: "47990-000",
    country: "BR",
    mapsUrl:
      "https://www.google.com/maps/search/?api=1&query=Av.+da+Matriz,+782,+Formosa+do+Rio+Preto+-+BA,+47990-000",
  },
  organizer: {
    name: "Forró Eletrônico",
    instagram: "", // TODO: URL do perfil oficial (vazio = link escondido)
    /** Contato principal (botão de WhatsApp). */
    whatsapp: "5577999828813",
    contacts: [
      { whatsapp: "5577999828813", display: "(77) 99982-8813" },
      { whatsapp: "5577998222272", display: "(77) 99822-2272" },
    ] satisfies Contact[],
    email: "",
  },
  artists: [
    {
      name: "RDEZ",
      tagline: "Forrozão RDEZ · A pegada é essa!",
      headliner: true,
      image: "/artists/rdez.jpg",
    },
    {
      name: "DJ Ryan Andrade",
      tagline: "Comanda a pista a noite toda",
      image: "/artists/dj-ryan-andrade.jpg",
      logo: { src: "/artists/dj-ryan-andrade-logo.png", width: 354, height: 111 },
    },
  ] satisfies Artist[],
  /**
   * Capacidade total de ingressos à venda. TODO(organizador): confirmar
   * capacidade do Rancho Verde.
   */
  capacity: 1000,
  /**
   * Lotes, em ordem de prioridade. Em cada momento vendem só os lotes cuja
   * janela de datas está aberta; dentre eles, o primeiro com sobra.
   *  - até 18/12: 50 primeiros a R$ 25, os 100 seguintes a R$ 30, depois R$ 35
   *  - de 19/12 a 25/12 (última semana): R$ 40
   *  - 26/12 (dia do show): R$ 50
   */
  lots: [
    { id: "promo", name: "Promocional", priceCents: 2500, quantity: 50, endsAt: LAST_WEEK_AT },
    { id: "lote-1", name: "1º Lote", priceCents: 3000, quantity: 100, endsAt: LAST_WEEK_AT },
    { id: "lote-2", name: "2º Lote", priceCents: 3500, endsAt: LAST_WEEK_AT },
    { id: "lote-3", name: "Última semana", priceCents: 4000, startsAt: LAST_WEEK_AT, endsAt: SHOW_DAY_AT },
    { id: "lote-4", name: "No dia do show", priceCents: 5000, startsAt: SHOW_DAY_AT, endsAt: EVENT_END_AT },
  ] satisfies Lot[],
  /** Máximo de ingressos por pedido. */
  maxPerOrder: 6,
  /** Minutos que um pedido PIX segura os ingressos antes de expirar. */
  reservationMinutes: 30,
} as const;

export const TOTAL_CAPACITY: number = EVENT.capacity;

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"
).replace(/\/$/, "");
