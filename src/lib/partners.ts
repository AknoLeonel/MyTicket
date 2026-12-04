import { EVENT, type Lot } from "@/config/event";
import { randomCode } from "@/lib/codes";
import { lotWindow } from "@/lib/pricing";
import type { LotLine, PartnerKind } from "@/lib/types";

/**
 * Regras da venda fora do site (revendedores e patrocinadores) — funções PURAS.
 *
 * - Revendedor vende em DINHEIRO seguindo a tabela do site POR DATA
 *   (R$ 35 até 18/12, R$ 40 na última semana, R$ 50 no dia). A promoção de
 *   quantidade do site (50 primeiros a R$ 25, 100 seguintes a R$ 30) NÃO vale para a revenda: o preço
 *   é o do lote aberto agora que não tem quantidade própria.
 * - Patrocinador emite CORTESIAS (R$ 0).
 * - Nada disso entra na capacidade nem no consumo dos lotes do site.
 */

export const DEFAULT_QUOTA: Record<PartnerKind, number> = { revendedor: 100, patrocinador: 4 };
export const MAX_QUOTA = 1000;
/** Máximo de ingressos numa única venda do revendedor. */
export const MAX_PER_OFFLINE_SALE = 10;

export const REVENDA_LOT_ID = "revenda";
export const CORTESIA_LOT_ID = "cortesia";

/**
 * Lote de referência para o preço da revenda em `now`: o primeiro lote aberto
 * SEM quantidade própria; se todos os abertos tiverem quantidade, o último aberto.
 * null = nenhum lote aberto (antes do início ou depois do fim das vendas).
 */
export function resellerLot(now: Date | number = Date.now(), lots: readonly Lot[] = EVENT.lots): Lot | null {
  const open = lots.filter((l) => lotWindow(l, now) === "open");
  if (open.length === 0) return null;
  return open.find((l) => typeof l.quantity !== "number") ?? open[open.length - 1];
}

/** Linha do pedido de uma venda fora do site (ou null = fora do prazo de vendas). */
export function offlineLine(
  kind: PartnerKind,
  quantity: number,
  now: Date | number = Date.now(),
  lots: readonly Lot[] = EVENT.lots,
): LotLine | null {
  if (kind === "patrocinador") {
    return { lotId: CORTESIA_LOT_ID, lotName: "Cortesia", unitPriceCents: 0, quantity };
  }
  const lot = resellerLot(now, lots);
  if (!lot) return null;
  return { lotId: REVENDA_LOT_ID, lotName: `${lot.name} · revenda`, unitPriceCents: lot.priceCents, quantity };
}

/** Segredo do link de acesso do parceiro (31^24 ≈ 6×10^35 combinações). */
export function partnerAccessToken(): string {
  return randomCode(24);
}

export const PARTNER_TOKEN_RE = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{24}$/;
