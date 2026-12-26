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
  /** Horário em que sobe no palco, como na arte (ex: "21h", "2h30"). */
  time?: string;
  /** false = nome provisório ("Convidado 2"): não aparece no line-up nem no SEO. Padrão: confirmado. */
  confirmed?: boolean;
  /**
   * Atração surpresa (spoiler): aparece no line-up como card misterioso, sem nome.
   * NUNCA coloque o nome real aqui — esta config também vai para o navegador.
   * `image` = foto já desfocada (gere um arquivo novo, não aponte para a foto real).
   */
  surprise?: { image?: string };
};

/** Patrocinador: logo quadrado em /public/sponsors (fundo já incluso no arquivo). */
export type Sponsor = {
  name: string;
  logo: string;
  /** Patrocinador principal: arte em faixa (1200x375), exibida larga acima da grade. */
  featured?: boolean;
};

export type Contact = {
  /** Somente dígitos com DDI+DDD, ex: "5577999828813" (usado no link do WhatsApp). */
  whatsapp: string;
  /** Como exibir, ex: "(77) 99982-8813". */
  display: string;
};

/** Viradas por data: 1º lote até 9/12; uma semana antes sobe para R$ 40; no dia, R$ 50. */
const FIRST_LOT_END = "2026-12-10T00:00:00-03:00";
// R$ 40 a partir de 21/12: o organizador adiantou a virada no próprio dia 21/12.
const LAST_WEEK_AT = "2026-12-21T00:00:00-03:00";
const SHOW_DAY_AT = "2026-12-26T00:00:00-03:00";
/** Fim do show: vendas online encerram aqui. */
const EVENT_END_AT = "2026-12-27T04:00:00-03:00";

export const EVENT = {
  id: "forro-eletronico-2026",
  slug: "forro-eletronico",
  name: "Forró Eletro",
  edition: "2026",
  tagline: "A maior noite de forró de Formosa do Rio Preto",
  description:
    "Forró Eletro 2026 com RDEZ, Novo Swing, Du Boladão e DJ Ryan Andrade na Pousada Rancho Verde, em Formosa do Rio Preto (BA). Compre seu ingresso online, receba o QR Code na hora e entre sem fila.",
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
    name: "Forró Eletro",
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
      time: "21h",
    },
    { name: "Novo Swing", tagline: "Abre a madrugada no swing", image: "/artists/novo-swing.jpg", time: "00h" },
    {
      name: "Du Boladão",
      tagline: "É o Boladão na cena",
      image: "/artists/du-boladao.jpg",
      logo: { src: "/artists/du-boladao-marca.png", width: 720, height: 335 },
      time: "2h30",
    },
    {
      name: "DJ Ryan Andrade",
      tagline: "Comanda a pista até o fim",
      image: "/artists/dj-ryan-andrade.jpg",
      logo: { src: "/artists/dj-ryan-andrade-logo.png", width: 354, height: 111 },
      time: "4h",
    },
    // Atração surpresa (spoiler): { name: "Atração surpresa", tagline: "Revelamos em breve", surprise: {} } — nunca o nome real.
  ] satisfies Artist[],
  /** Patrocinadores (logos em /public/sponsors, ordem de exibição). */
  sponsors: [
    // Principal primeiro; depois a ordem da arte do line-up, com os novos no fim.
    { name: "Metalúrgica V-NUB", logo: "/sponsors/metalurgica-v-nub.jpg", featured: true },
    { name: "PS Estética Automotiva Avançada", logo: "/sponsors/ps-estetica.jpg" },
    { name: "Rancho Pizzaria e Hamburgueria", logo: "/sponsors/rancho-pizzaria.jpg" },
    { name: "VisuArtes Comunicação Visual", logo: "/sponsors/visuartes.jpg" },
    { name: "Sanderson Produções & Eventos", logo: "/sponsors/sanderson-producoes.jpg" },
    { name: "PS iPhones", logo: "/sponsors/ps-iphones.jpg" },
    { name: "Dr. Hiagor Miranda Odontologia", logo: "/sponsors/dr-hiagor-miranda.jpg" },
    { name: "Restaurante M&M Coaceral", logo: "/sponsors/restaurante-mm.jpg" },
    { name: "Maria Rosa", logo: "/sponsors/maria-rosa.jpg" },
    { name: "Igor Imports", logo: "/sponsors/igor-imports.jpg" },
    { name: "Carvalho Lanches", logo: "/sponsors/carvalho-lanches.jpg" },
    { name: "Distribuidora Gabriel", logo: "/sponsors/distribuidora-gabriel.jpg" },
    { name: "Vereador Carlinhos Proluz", logo: "/sponsors/carlinhos-proluz.jpg" },
    { name: "Posto Urucuia", logo: "/sponsors/posto-urucuia.jpg" },
    { name: "Vereador Enfermeiro Hildjane", logo: "/sponsors/enfermeiro-hildjane.jpg" },
    { name: "Supermercado Miranda", logo: "/sponsors/supermercado-miranda.jpg" },
    { name: "Cinderela Modas e Calçados", logo: "/sponsors/cinderela.jpg" },
  ] satisfies Sponsor[] as readonly Sponsor[],
  /** Pontos de venda oficiais (venda presencial), na ordem da divulgação do organizador. */
  salesPoints: [
    "PS iPhones",
    "Igor Imports",
    "Peteco Peteco",
    "Everaldo",
    "Açaí Pesadão",
    "Point do Pedinha",
    "Empório da Jantinha",
    "Carvalho Lanches",
    "Panificadora Conquista",
  ] as readonly string[],
  /**
   * Capacidade total de ingressos à venda. TODO(organizador): confirmar
   * capacidade do Rancho Verde.
   */
  capacity: 1000,
  /**
   * Lotes, em ordem de prioridade. Em cada momento vendem só os lotes cuja
   * janela de datas está aberta; dentre eles, o primeiro com sobra.
   *  - até 9/12: R$ 25 (1º lote)
   *  - de 10/12 a 20/12: R$ 35
   *  - de 21/12 a 25/12 (última semana): R$ 40
   *  - 26/12 (dia do show): R$ 50
   */
  lots: [
    // id "promo" mantido: já há ingressos vendidos nele (era o promocional de 50).
    { id: "promo", name: "1º Lote", priceCents: 2500, endsAt: FIRST_LOT_END },
    { id: "lote-2", name: "2º Lote", priceCents: 3500, startsAt: FIRST_LOT_END, endsAt: LAST_WEEK_AT },
    { id: "lote-3", name: "Última semana", priceCents: 4000, startsAt: LAST_WEEK_AT, endsAt: SHOW_DAY_AT },
    { id: "lote-4", name: "No dia do show", priceCents: 5000, startsAt: SHOW_DAY_AT, endsAt: EVENT_END_AT },
  ] satisfies Lot[] as readonly Lot[],
  /** Máximo de ingressos por pedido. */
  maxPerOrder: 6,
  /** Minutos que um pedido PIX segura os ingressos antes de expirar. */
  reservationMinutes: 30,
} as const;

export const TOTAL_CAPACITY: number = EVENT.capacity;

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"
).replace(/\/$/, "");
