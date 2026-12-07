import { describe, expect, it } from "vitest";
import { EVENT, TOTAL_CAPACITY } from "@/config/event";
import { activeLots, computeAvailability, priceOrder } from "@/lib/pricing";

/** Tabela real do Forró Eletro 2026 (src/config/event.ts), com datas fixas. */
const at = (iso: string) => ({ now: new Date(iso) });
const FIRST = at("2026-12-08T15:00:00-03:00");
const EARLY = at("2026-12-10T15:00:00-03:00");
const LAST_WEEK = at("2026-12-20T15:00:00-03:00");
const SHOW_DAY = at("2026-12-26T15:00:00-03:00");

describe("tabela de preços do evento", () => {
  it("até 9/12: 1º lote a R$ 25 para todos (sem limite de quantidade)", () => {
    expect(priceOrder(0, 1, EVENT.lots, FIRST)!.totalCents).toBe(2500);
    expect(priceOrder({ promo: 300 }, 6, EVENT.lots, FIRST)!.totalCents).toBe(6 * 2500);
    const a = computeAvailability(0, 0, EVENT.lots, undefined, FIRST);
    expect(a.currentLot).toMatchObject({ id: "promo", name: "1º Lote", priceCents: 2500, limited: false });
    expect(a.nextLot).toMatchObject({ id: "lote-2", priceCents: 3500, startsAt: "2026-12-10T00:00:00-03:00" });
  });

  it("virada exata à meia-noite de 10/12: R$ 35", () => {
    expect(priceOrder(0, 1, EVENT.lots, at("2026-12-09T23:59:59-03:00"))!.totalCents).toBe(2500);
    expect(priceOrder(0, 1, EVENT.lots, at("2026-12-10T00:00:00-03:00"))!.totalCents).toBe(3500);
  });

  it("de 10/12 a 18/12: R$ 35, só a capacidade total como limite", () => {
    const a = computeAvailability(150, 0, EVENT.lots, { promo: 150 }, EARLY);
    expect(a.currentLot).toMatchObject({ id: "lote-2", priceCents: 3500, limited: false, remainingInLot: TOTAL_CAPACITY - 150 });
    expect(a.nextLot).toMatchObject({ id: "lote-3", priceCents: 4000, startsAt: "2026-12-19T00:00:00-03:00" });
  });

  it("virada exata à meia-noite de 19/12", () => {
    expect(priceOrder(0, 1, EVENT.lots, at("2026-12-18T23:59:59-03:00"))!.totalCents).toBe(3500);
    expect(priceOrder(0, 1, EVENT.lots, at("2026-12-19T00:00:00-03:00"))!.totalCents).toBe(4000);
  });

  it("última semana: R$ 40 para todos", () => {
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
    const usage = { promo: 100, "lote-2": TOTAL_CAPACITY - 102 };
    expect(priceOrder(usage, 2, EVENT.lots, LAST_WEEK)!.totalCents).toBe(8000);
    expect(priceOrder(usage, 3, EVENT.lots, LAST_WEEK)).toBeNull();
    const a = computeAvailability(TOTAL_CAPACITY, 0, EVENT.lots, { promo: 100, "lote-2": TOTAL_CAPACITY - 100 }, LAST_WEEK);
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
