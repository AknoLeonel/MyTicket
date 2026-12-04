import { EVENT, type Lot } from "@/config/event";
import type { Availability } from "@/lib/types";

/** Situação de cada lote para exibição (landing + JSON-LD). Função pura. */
export type LotState = "vigente" | "esgotado" | "em-breve";

export type LotView = Lot & {
  state: LotState;
  /** Ingressos ainda livres neste lote (pagos + reservados contam como ocupados). */
  remaining: number;
  /** 0..1 — fração já ocupada do lote. */
  progress: number;
};

export function lotViews(av: Availability | null, lots: readonly Lot[] = EVENT.lots): LotView[] {
  const taken = av ? Math.min(av.sold + av.reserved, av.capacity) : 0;
  let start = 0;
  return lots.map((lot) => {
    const end = start + lot.quantity;
    const used = Math.min(Math.max(taken - start, 0), lot.quantity);
    const state: LotState = taken >= end ? "esgotado" : taken >= start ? "vigente" : "em-breve";
    start = end;
    return { ...lot, state, remaining: lot.quantity - used, progress: used / lot.quantity };
  });
}

/** Lote vigente sem depender do banco (fallback para quando a leitura falha). */
export function fallbackCurrentLot() {
  const lot = EVENT.lots[0];
  return { id: lot.id, name: lot.name, priceCents: lot.priceCents };
}
