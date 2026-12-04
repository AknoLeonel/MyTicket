import { describe, expect, it } from "vitest";
import type { Lot } from "@/config/event";
import { computeAvailability as ca, priceOrder as po, type LotUsage } from "@/lib/pricing";

/** Lotes só por quantidade (sem datas) → testes independem do dia em que rodam. */
const LOTS: Lot[] = [
  { id: "lote-1", name: "1º Lote", priceCents: 2500, quantity: 100 },
  { id: "lote-2", name: "2º Lote", priceCents: 3500, quantity: 900 },
];
const priceOrder = (u: number | LotUsage, q: number) => po(u, q, LOTS);
const computeAvailability = (s: number, r: number, _l?: undefined, u?: LotUsage) => ca(s, r, LOTS, u);

describe("priceOrder", () => {
  it("primeiro ingresso sai no 1º lote", () => {
    const r = priceOrder(0, 1)!;
    expect(r.lines).toEqual([{ lotId: "lote-1", lotName: "1º Lote", unitPriceCents: 2500, quantity: 1 }]);
    expect(r.totalCents).toBe(2500);
  });

  it("pedido que cruza a virada: taken=98 qty=5 → 2×2500 + 3×3500", () => {
    const r = priceOrder(98, 5)!;
    expect(r.lines.map((l) => [l.lotId, l.quantity, l.unitPriceCents])).toEqual([
      ["lote-1", 2, 2500],
      ["lote-2", 3, 3500],
    ]);
    expect(r.totalCents).toBe(2 * 2500 + 3 * 3500);
  });

  it("exatamente na virada: taken=100 → tudo no 2º lote", () => {
    const r = priceOrder(100, 2)!;
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0].lotId).toBe("lote-2");
    expect(r.totalCents).toBe(7000);
  });

  it("último ingresso do 1º lote", () => {
    expect(priceOrder(99, 1)!.totalCents).toBe(2500);
  });

  it("esgotado / acima da capacidade → null", () => {
    expect(priceOrder(1000, 1)).toBeNull();
    expect(priceOrder(998, 3)).toBeNull();
    expect(priceOrder(997, 3)!.totalCents).toBe(3 * 3500);
  });

  it("quantidade inválida → null", () => {
    expect(priceOrder(0, 0)).toBeNull();
    expect(priceOrder(0, -1)).toBeNull();
    expect(priceOrder(0, 1.5)).toBeNull();
    expect(priceOrder(0, Number.NaN)).toBeNull();
  });
});

describe("computeAvailability", () => {
  it("início das vendas", () => {
    const a = computeAvailability(0, 0);
    expect(a).toMatchObject({ capacity: 1000, remaining: 1000, soldOut: false });
    expect(a.currentLot).toMatchObject({ id: "lote-1", priceCents: 2500, remainingInLot: 100 });
    expect(a.nextLot).toMatchObject({ id: "lote-2", priceCents: 3500 });
  });

  it("reservas contam para o lote vigente", () => {
    const a = computeAvailability(60, 39);
    expect(a.currentLot).toMatchObject({ id: "lote-1", remainingInLot: 1 });
    expect(a.remaining).toBe(901);
  });

  it("virada automática para o 2º lote", () => {
    const a = computeAvailability(100, 0);
    expect(a.currentLot).toMatchObject({ id: "lote-2", priceCents: 3500, remainingInLot: 900 });
    expect(a.nextLot).toBeNull();
  });

  it("esgotado", () => {
    const a = computeAvailability(990, 10);
    expect(a.soldOut).toBe(true);
    expect(a.currentLot).toBeNull();
    expect(a.remaining).toBe(0);
  });

  it("venda acima da capacidade (pagamento tardio) não gera remaining negativo", () => {
    expect(computeAvailability(1003, 0).remaining).toBe(0);
  });
});

describe("preço por consumo real de lote", () => {
  it("reserva do 1º lote que expirou volta a ser vendida a R$ 25 mesmo com o 2º lote aberto", () => {
    // 94 do lote 1 vendidos, 6 do lote 2 vendidos (o pedido 94..99 expirou)
    const usage = { "lote-1": 94, "lote-2": 6 };
    const r = priceOrder(usage, 8)!;
    expect(r.lines.map((l) => [l.lotId, l.quantity])).toEqual([
      ["lote-1", 6],
      ["lote-2", 2],
    ]);
    const a = computeAvailability(100, 0, undefined, usage);
    expect(a.currentLot).toMatchObject({ id: "lote-1", remainingInLot: 6 });
    expect(a.usedByLot).toEqual(usage);
  });

  it("lote 1 cheio → tudo no 2º lote", () => {
    expect(priceOrder({ "lote-1": 100, "lote-2": 0 }, 2)!.totalCents).toBe(7000);
  });

  it("respeita a capacidade total", () => {
    expect(priceOrder({ "lote-1": 100, "lote-2": 899 }, 2)).toBeNull();
    expect(priceOrder({ "lote-1": 100, "lote-2": 899 }, 1)!.totalCents).toBe(3500);
  });
});
