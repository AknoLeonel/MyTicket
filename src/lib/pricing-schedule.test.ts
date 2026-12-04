import { describe, expect, it } from "vitest";
import { EVENT, TOTAL_CAPACITY } from "@/config/event";
import { activeLots, computeAvailability, priceOrder } from "@/lib/pricing";

/** Tabela real do Forró Eletrônico 2026 (src/config/event.ts), com datas fixas. */
const at = (iso: string) => ({ now: new Date(iso) });
const EARLY = at("2026-12-10T15:00:00-03:00");
const LAST_WEEK = at("2026-12-20T15:00:00-03:00");
const SHOW_DAY = at("2026-12-26T15:00:00-03:00");

describe("tabela de preços do evento", () => {
  it("até 18/12: 50 primeiros a R$ 25", () => {
    expect(priceOrder(0, 1, EVENT.lots, EARLY)!.totalCents).toBe(2500);
    const cross = priceOrder({ promo: 48 }, 4, EVENT.lots, EARLY)!;
    expect(cross.lines.map((l) => [l.lotId, l.quantity, l.unitPriceCents])).toEqual([
      ["promo", 2, 2500],
      ["lote-1", 2, 3000],
    ]);
    const a = computeAvailability(0, 0, EVENT.lots, undefined, EARLY);
    expect(a.currentLot).toMatchObject({ id: "promo", priceCents: 2500, remainingInLot: 50, limited: true });
    expect(a.nextLot).toMatchObject({ id: "lote-1", priceCents: 3000, startsAt: null });
  });

  it("depois dos 50: 100 a R$ 30, depois R$ 35", () => {
    expect(priceOrder({ promo: 50 }, 1, EVENT.lots, EARLY)!.totalCents).toBe(3000);
    const cross = priceOrder({ promo: 50, "lote-1": 98 }, 4, EVENT.lots, EARLY)!;
    expect(cross.lines.map((l) => [l.lotId, l.quantity, l.unitPriceCents])).toEqual([
      ["lote-1", 2, 3000],
      ["lote-2", 2, 3500],
    ]);
    const a = computeAvailability(50, 0, EVENT.lots, { promo: 50 }, EARLY);
    expect(a.currentLot).toMatchObject({ id: "lote-1", priceCents: 3000, remainingInLot: 100, limited: true });
    expect(a.nextLot).toMatchObject({ id: "lote-2", priceCents: 3500, startsAt: null });
  });

  it("2º lote não tem limite próprio: só a capacidade total", () => {
    const a = computeAvailability(150, 0, EVENT.lots, { promo: 50, "lote-1": 100 }, EARLY);
    expect(a.currentLot).toMatchObject({ id: "lote-2", priceCents: 3500, limited: false, remainingInLot: TOTAL_CAPACITY - 150 });
    expect(a.nextLot).toMatchObject({ id: "lote-3", priceCents: 4000, startsAt: "2026-12-19T00:00:00-03:00" });
  });

  it("virada exata à meia-noite de 19/12", () => {
    expect(priceOrder(0, 1, EVENT.lots, at("2026-12-18T23:59:59-03:00"))!.totalCents).toBe(2500);
    expect(priceOrder(0, 1, EVENT.lots, at("2026-12-19T00:00:00-03:00"))!.totalCents).toBe(4000);
  });

  it("última semana: R$ 40 para todos, mesmo com promocional sobrando", () => {
    const r = priceOrder({ promo: 10 }, 3, EVENT.lots, LAST_WEEK)!;
    expect(r.lines).toEqual([{ lotId: "lote-3", lotName: "Última semana", unitPriceCents: 4000, quantity: 3 }]);
    expect(activeLots(EVENT.lots, LAST_WEEK).map((l) => l.id)).toEqual(["lote-3"]);
  });

  it("no dia do show: R$ 50", () => {
    expect(priceOrder(0, 2, EVENT.lots, SHOW_DAY)!.totalCents).toBe(10000);
    const a = computeAvailability(0, 0, EVENT.lots, undefined, SHOW_DAY);
    expect(a.currentLot).toMatchObject({ id: "lote-4", priceCents: 5000 });
    expect(a.nextLot).toBeNull();
  });

  it("capacidade é global: consumo de lotes já fechados conta", () => {
    const usage = { "lote-1": 100, "lote-2": TOTAL_CAPACITY - 102 };
    expect(priceOrder(usage, 2, EVENT.lots, LAST_WEEK)!.totalCents).toBe(8000);
    expect(priceOrder(usage, 3, EVENT.lots, LAST_WEEK)).toBeNull();
    const a = computeAvailability(TOTAL_CAPACITY, 0, EVENT.lots, { "lote-1": 100, "lote-2": TOTAL_CAPACITY - 100 }, LAST_WEEK);
    expect(a.soldOut).toBe(true);
  });

  it("depois do show: vendas encerradas (não 'esgotado')", () => {
    const after = at("2026-12-27T04:00:00-03:00");
    expect(priceOrder(0, 1, EVENT.lots, after)).toBeNull();
    const a = computeAvailability(10, 0, EVENT.lots, undefined, after);
    expect(a).toMatchObject({ soldOut: true, salesClosed: true, currentLot: null });
    expect(computeAvailability(0, 0, EVENT.lots, undefined, SHOW_DAY).salesClosed).toBe(false);
  });

  it("asOf traz o relógio do servidor usado no cálculo", () => {
    expect(computeAvailability(0, 0, EVENT.lots, undefined, EARLY).asOf).toBe(new Date("2026-12-10T15:00:00-03:00").toISOString());
  });
});
