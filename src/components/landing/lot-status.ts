import { EVENT, type Lot } from "@/config/event";
import { activeLots, lotWindow } from "@/lib/pricing";
import type { Availability } from "@/lib/types";

/** Situação de cada lote para exibição (landing + JSON-LD). Função pura. */
export type LotState = "vigente" | "esgotado" | "em-breve" | "encerrado";

export type LotView = Lot & {
  state: LotState;
  /** Ingressos ainda livres neste lote (só faz sentido em lote com quantidade própria). */
  remaining: number | null;
  /** 0..1 — fração já ocupada do lote (null = lote sem quantidade própria). */
  progress: number | null;
  /** true = ainda não abriu por DATA (abre em `startsAt`). */
  waitsForDate: boolean;
};

/**
 * Estado de cada lote combinando data e estoque:
 *  - encerrado: janela de datas já fechou (ex.: R$ 30/35 depois de 19/12)
 *  - em-breve:  janela ainda não abriu, ou está aberta mas um lote anterior ainda tem sobra
 *  - vigente:   é o lote que vende AGORA
 *  - esgotado:  aberto por data, mas a quantidade própria acabou
 */
export function lotViews(
  av: Availability | null,
  lots: readonly Lot[] = EVENT.lots,
  now: Date | number = Date.now(),
): LotView[] {
  const used = av?.usedByLot ?? {};
  return lots.map((lot) => {
    const window = lotWindow(lot, now);
    const usedHere = Math.max(0, used[lot.id] ?? 0);
    const remaining = typeof lot.quantity === "number" ? Math.max(0, lot.quantity - usedHere) : null;
    const progress = typeof lot.quantity === "number" ? Math.min(1, usedHere / lot.quantity) : null;
    let state: LotState;
    if (window === "ended") state = "encerrado";
    else if (av?.soldOut && !av.salesClosed) state = "esgotado";
    else if (window === "before") state = "em-breve";
    else if (av?.currentLot?.id === lot.id) state = "vigente";
    else if (remaining === 0 || (av?.soldOut ?? false)) state = "esgotado";
    else if (!av && activeLots(lots, { now })[0]?.id === lot.id) state = "vigente";
    else state = "em-breve";
    return { ...lot, state, remaining, progress, waitsForDate: window === "before" };
  });
}

/**
 * "Últimos ingressos" só quando é verdade: sobra <= 25% do lote (mínimo 10).
 * Antes disso a landing fala de urgência sem mostrar números.
 */
export function isLastOnes(remaining: number | null, quantity: number | undefined): boolean {
  if (remaining === null || !quantity) return false;
  return remaining > 0 && remaining <= Math.max(10, Math.ceil(quantity * 0.25));
}

/** Lote vigente sem depender do banco (fallback para quando a leitura falha). */
export function fallbackCurrentLot() {
  const lot = activeLots()[0] ?? EVENT.lots[EVENT.lots.length - 1];
  return { id: lot.id, name: lot.name, priceCents: lot.priceCents };
}
