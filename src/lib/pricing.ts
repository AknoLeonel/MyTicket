import { EVENT, TOTAL_CAPACITY, type Lot } from "@/config/event";
import type { Availability, LotLine } from "@/lib/types";

/**
 * Regras de preço por lote — funções PURAS (sem I/O), usadas tanto pelo
 * store em memória quanto espelhadas na função SQL do Supabase.
 *
 * O preço é decidido pelo CONSUMO REAL de cada lote, não pela posição na fila:
 *   usado(lote) = ingressos emitidos (válidos/usados) do lote
 *               + quantidades daquele lote em pedidos pendentes no prazo.
 * Cada ingresso novo sai do PRIMEIRO lote com sobra (lote.quantity - usado > 0).
 * Assim, se uma reserva do 1º lote expira, essas vagas voltam a ser vendidas a
 * R$ 25 — exatamente 100 ingressos saem no 1º lote, nem mais nem menos.
 *
 * Por compatibilidade, `usage` pode ser um número (`taken` = pagos + reservados):
 * nesse caso o consumo é considerado "empacotado" (lote 1 enche primeiro).
 */

/** lotId → ingressos consumidos (emitidos + reservados no prazo). */
export type LotUsage = Readonly<Record<string, number>>;

/** Converte `taken` em consumo empacotado por lote (lote 1 enche primeiro). */
export function packedUsage(taken: number, lots: readonly Lot[] = EVENT.lots): Record<string, number> {
  const usage: Record<string, number> = {};
  let left = Math.max(0, taken);
  for (const lot of lots) {
    const used = Math.min(left, lot.quantity);
    usage[lot.id] = used;
    left -= used;
  }
  // Excesso (venda acima da capacidade por pagamento tardio) fica no último lote.
  if (left > 0 && lots.length > 0) usage[lots[lots.length - 1].id] += left;
  return usage;
}

function toUsage(usage: number | LotUsage, lots: readonly Lot[]): LotUsage {
  return typeof usage === "number" ? packedUsage(usage, lots) : usage;
}

const totalUsed = (usage: LotUsage, lots: readonly Lot[]) => lots.reduce((s, l) => s + Math.max(0, usage[l.id] ?? 0), 0);

export function priceOrder(
  usage: number | LotUsage,
  quantity: number,
  lots: readonly Lot[] = EVENT.lots,
): { lines: LotLine[]; totalCents: number } | null {
  if (!Number.isInteger(quantity) || quantity < 1) return null;
  const used = toUsage(usage, lots);
  const capacity = lots.reduce((s, l) => s + l.quantity, 0);
  if (totalUsed(used, lots) + quantity > capacity) return null;

  const lines: LotLine[] = [];
  let left = quantity;
  for (const lot of lots) {
    if (left === 0) break;
    const free = Math.max(0, lot.quantity - Math.max(0, used[lot.id] ?? 0));
    if (free === 0) continue;
    const take = Math.min(left, free);
    lines.push({ lotId: lot.id, lotName: lot.name, unitPriceCents: lot.priceCents, quantity: take });
    left -= take;
  }
  if (left > 0) return null; // não deveria acontecer (capacidade já conferida)
  const totalCents = lines.reduce((s, l) => s + l.unitPriceCents * l.quantity, 0);
  return { lines, totalCents };
}

export function computeAvailability(
  sold: number,
  reserved: number,
  lots: readonly Lot[] = EVENT.lots,
  usage?: LotUsage,
): Availability {
  const capacity = lots.reduce((s, l) => s + l.quantity, 0);
  const remaining = Math.max(0, capacity - sold - reserved);
  const used = usage ?? packedUsage(sold + reserved, lots);
  let current: Availability["currentLot"] = null;
  let next: Availability["nextLot"] = null;
  if (remaining > 0) {
    for (let i = 0; i < lots.length; i++) {
      const lot = lots[i];
      const free = Math.max(0, lot.quantity - Math.max(0, used[lot.id] ?? 0));
      if (free > 0) {
        current = { id: lot.id, name: lot.name, priceCents: lot.priceCents, remainingInLot: Math.min(free, remaining) };
        const n = lots[i + 1];
        next = n ? { id: n.id, name: n.name, priceCents: n.priceCents } : null;
        break;
      }
    }
  }
  const usedByLot: Record<string, number> = {};
  for (const l of lots) usedByLot[l.id] = Math.max(0, used[l.id] ?? 0);
  return {
    capacity,
    sold,
    reserved,
    remaining,
    currentLot: current,
    nextLot: next,
    soldOut: current === null,
    usedByLot,
  };
}

export { TOTAL_CAPACITY };
