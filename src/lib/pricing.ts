import { EVENT, TOTAL_CAPACITY, type Lot } from "@/config/event";
import type { Availability, LotLine } from "@/lib/types";

/**
 * Regras de preço por lote — funções PURAS (sem I/O), usadas pelo store em
 * memória, pelo checkout (cliente) e espelhadas na função SQL do Supabase.
 *
 * Duas viradas combinadas:
 *  1. POR DATA: cada lote pode ter janela [startsAt, endsAt). Fora dela ele
 *     não vende (ex.: R$ 40 só na última semana, R$ 50 só no dia).
 *  2. POR QUANTIDADE: dentre os lotes abertos, cada ingresso sai do PRIMEIRO
 *     com sobra pelo CONSUMO REAL:
 *       usado(lote) = ingressos emitidos (válidos/usados) do lote
 *                   + quantidades daquele lote em pedidos pendentes no prazo.
 *     Assim, se uma reserva do 1º lote expira, a vaga volta a ser vendida no
 *     1º lote — exatamente 100 ingressos saem nele, nem mais nem menos.
 *
 * A capacidade é GLOBAL (EVENT.capacity): soma o consumo de TODOS os lotes,
 * inclusive os que já fecharam por data. Lote sem `quantity` só é limitado
 * pela capacidade global.
 *
 * Por compatibilidade, `usage` pode ser um número (`taken` = pagos + reservados):
 * nesse caso o consumo é considerado "empacotado" (lote 1 enche primeiro).
 */

/** lotId → ingressos consumidos (emitidos + reservados no prazo). */
export type LotUsage = Readonly<Record<string, number>>;

/** Lote com quantidade resolvida (sem limite próprio → capacidade total). */
export type ResolvedLot = Lot & { quantity: number };

export type PricingOptions = {
  /** Capacidade total. Padrão: EVENT.capacity (ou a soma dos lotes, se todos têm quantidade e não são os do evento). */
  capacity?: number;
  /** Momento de referência para as janelas de data. Padrão: agora. */
  now?: Date | number;
};

export type LotWindow = "before" | "open" | "ended";

export function lotWindow(lot: Lot, now: Date | number = Date.now()): LotWindow {
  const t = typeof now === "number" ? now : now.getTime();
  if (lot.startsAt && t < Date.parse(lot.startsAt)) return "before";
  if (lot.endsAt && t >= Date.parse(lot.endsAt)) return "ended";
  return "open";
}

function defaultCapacity(lots: readonly Lot[]): number {
  if (lots === EVENT.lots) return TOTAL_CAPACITY;
  if (lots.length > 0 && lots.every((l) => typeof l.quantity === "number")) {
    return lots.reduce((s, l) => s + (l.quantity ?? 0), 0);
  }
  return TOTAL_CAPACITY;
}

function resolve(lot: Lot, capacity: number): ResolvedLot {
  return { ...lot, quantity: lot.quantity ?? capacity };
}

/**
 * Lotes abertos no momento `now`, em ordem, com quantidade resolvida.
 * É isto que o servidor envia para a função SQL `create_order` (p_lots).
 */
export function activeLots(lots: readonly Lot[] = EVENT.lots, opts: PricingOptions = {}): ResolvedLot[] {
  const capacity = opts.capacity ?? defaultCapacity(lots);
  const now = opts.now ?? Date.now();
  return lots.filter((l) => lotWindow(l, now) === "open").map((l) => resolve(l, capacity));
}

/** Converte `taken` em consumo empacotado por lote (lote 1 enche primeiro). */
export function packedUsage(
  taken: number,
  lots: readonly Lot[] = EVENT.lots,
  capacity: number = defaultCapacity(lots),
): Record<string, number> {
  const usage: Record<string, number> = {};
  let left = Math.max(0, taken);
  for (const lot of lots) {
    const used = Math.min(left, lot.quantity ?? capacity);
    usage[lot.id] = used;
    left -= used;
  }
  // Excesso (venda acima da capacidade por pagamento tardio) fica no último lote.
  if (left > 0 && lots.length > 0) usage[lots[lots.length - 1].id] += left;
  return usage;
}

function toUsage(usage: number | LotUsage, lots: readonly Lot[], capacity: number): LotUsage {
  return typeof usage === "number" ? packedUsage(usage, lots, capacity) : usage;
}

/** Soma do consumo de TODOS os lotes presentes no mapa (inclusive os já fechados). */
export function totalUsed(usage: LotUsage): number {
  return Object.values(usage).reduce((s, n) => s + Math.max(0, n ?? 0), 0);
}

export function priceOrder(
  usage: number | LotUsage,
  quantity: number,
  lots: readonly Lot[] = EVENT.lots,
  opts: PricingOptions = {},
): { lines: LotLine[]; totalCents: number } | null {
  if (!Number.isInteger(quantity) || quantity < 1) return null;
  const capacity = opts.capacity ?? defaultCapacity(lots);
  const used = toUsage(usage, lots, capacity);
  if (totalUsed(used) + quantity > capacity) return null;

  const lines: LotLine[] = [];
  let left = quantity;
  for (const lot of activeLots(lots, { capacity, now: opts.now })) {
    if (left === 0) break;
    const free = Math.max(0, lot.quantity - Math.max(0, used[lot.id] ?? 0));
    if (free === 0) continue;
    const take = Math.min(left, free);
    lines.push({ lotId: lot.id, lotName: lot.name, unitPriceCents: lot.priceCents, quantity: take });
    left -= take;
  }
  if (left > 0) return null; // nenhum lote aberto com sobra suficiente
  const totalCents = lines.reduce((s, l) => s + l.unitPriceCents * l.quantity, 0);
  return { lines, totalCents };
}

export function computeAvailability(
  sold: number,
  reserved: number,
  lots: readonly Lot[] = EVENT.lots,
  usage?: LotUsage,
  opts: PricingOptions = {},
): Availability {
  const capacity = opts.capacity ?? defaultCapacity(lots);
  const now = opts.now ?? Date.now();
  const remaining = Math.max(0, capacity - sold - reserved);
  const used = usage ?? packedUsage(sold + reserved, lots, capacity);

  let current: Availability["currentLot"] = null;
  let next: Availability["nextLot"] = null;
  if (remaining > 0) {
    for (let i = 0; i < lots.length; i++) {
      const lot = resolve(lots[i], capacity);
      if (lotWindow(lot, now) !== "open") continue;
      const free = Math.max(0, lot.quantity - Math.max(0, used[lot.id] ?? 0));
      if (free === 0) continue;
      current = {
        id: lot.id,
        name: lot.name,
        priceCents: lot.priceCents,
        remainingInLot: Math.min(free, remaining),
        // lote sem limite próprio: "restam no lote" não faz sentido na UI
        limited: typeof lots[i].quantity === "number",
        endsAt: lot.endsAt ?? null,
      };
      // Próximo = primeiro lote seguinte que ainda não fechou por data.
      const n = lots.slice(i + 1).find((l) => lotWindow(l, now) !== "ended");
      next = n ? { id: n.id, name: n.name, priceCents: n.priceCents, startsAt: n.startsAt ?? null } : null;
      break;
    }
  }
  const usedByLot: Record<string, number> = {};
  for (const [k, v] of Object.entries(used)) usedByLot[k] = Math.max(0, v ?? 0);
  for (const l of lots) usedByLot[l.id] ??= 0;
  return {
    capacity,
    sold,
    reserved,
    remaining,
    currentLot: current,
    nextLot: next,
    soldOut: current === null,
    // Sobra ingresso, mas nenhum lote aberto agora nem no futuro → prazo de venda acabou.
    salesClosed: current === null && remaining > 0 && !lots.some((l) => lotWindow(l, now) === "before"),
    asOf: new Date(now).toISOString(),
    usedByLot,
  };
}

export { TOTAL_CAPACITY };
