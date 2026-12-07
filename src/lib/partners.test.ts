import { describe, expect, it } from "vitest";
import { EVENT } from "@/config/event";
import type { Lot } from "@/config/event";
import { MemoryStore } from "@/lib/db/memory";
import { offlineLine, partnerAccessToken, PARTNER_TOKEN_RE, resellerLot } from "@/lib/partners";

const t = (iso: string) => new Date(iso);
const EARLY = t("2026-12-10T15:00:00-03:00");
const LAST_WEEK = t("2026-12-20T15:00:00-03:00");
const SHOW_DAY = t("2026-12-26T15:00:00-03:00");
const AFTER = t("2026-12-27T05:00:00-03:00");

describe("preço da revenda (tabela do site por data, sem promoções de quantidade)", () => {
  it("R$ 25 até 9/12, R$ 35 até 18/12, R$ 40 na última semana, R$ 50 no dia", () => {
    expect(resellerLot(t("2026-12-08T15:00:00-03:00"))?.priceCents).toBe(2500);
    expect(resellerLot(EARLY)?.priceCents).toBe(3500);
    expect(resellerLot(LAST_WEEK)?.priceCents).toBe(4000);
    expect(resellerLot(SHOW_DAY)?.priceCents).toBe(5000);
    expect(resellerLot(AFTER)).toBeNull();
  });

  it("linha do pedido: revenda com preço, patrocinador sempre cortesia", () => {
    expect(offlineLine("revendedor", 2, EARLY)).toEqual({
      lotId: "revenda",
      lotName: "2º Lote · revenda",
      unitPriceCents: 3500,
      quantity: 2,
    });
    expect(offlineLine("patrocinador", 4, AFTER)).toMatchObject({ lotId: "cortesia", unitPriceCents: 0, quantity: 4 });
    expect(offlineLine("revendedor", 1, AFTER)).toBeNull();
  });

  it("token do link é longo e no alfabeto sem ambíguos", () => {
    const a = partnerAccessToken();
    expect(a).toMatch(PARTNER_TOKEN_RE);
    expect(partnerAccessToken()).not.toBe(a);
  });
});

const LOTS: Lot[] = [
  { id: "lote-1", name: "1º Lote", priceCents: 2500, quantity: 10 },
  { id: "lote-2", name: "2º Lote", priceCents: 3500, quantity: 10 },
];

function makeStore() {
  return new MemoryStore({ persistPath: null, lots: LOTS, now: () => EARLY });
}

async function reseller(store: MemoryStore, quota = 5) {
  return store.createPartner({ kind: "revendedor", name: "João Revenda", phone: "(77) 99999-0000", quota, accessToken: partnerAccessToken() });
}

const sale = (partnerId: string, quantity: number) => ({
  partnerId,
  buyerName: "  Ana   Souza ",
  buyerPhone: "",
  quantity,
  unitPriceCents: 3500,
  lotName: "2º Lote · revenda",
});

describe("venda fora do site (MemoryStore)", () => {
  it("emite ingressos pagos e não mexe na capacidade nem nos lotes do site", async () => {
    const store = makeStore();
    const before = await store.getAvailability();
    const p = await reseller(store);
    const r = await store.createOfflineSale(sale(p.id, 3));
    if (!("order" in r)) throw new Error("esperava venda");
    expect(r.order).toMatchObject({ status: "paid", channel: "revenda", partnerId: p.id, totalCents: 10500 });
    expect(r.order.buyer.name).toBe("Ana Souza");
    expect(r.tickets).toHaveLength(3);
    expect(r.tickets.every((tk) => tk.status === "valid" && tk.priceCents === 3500 && tk.lotId === "revenda")).toBe(true);

    const after = await store.getAvailability();
    expect(after.sold).toBe(before.sold);
    expect(after.remaining).toBe(before.remaining);
    expect(after.currentLot).toEqual(before.currentLot);

    const stats = await store.getStats();
    expect(stats.revenueCents).toBe(0);
    expect(stats.paidOrders).toBe(0);
    expect(stats.offline).toMatchObject({ revendaTickets: 3, revendaCents: 10500, cortesiaTickets: 0 });
  });

  it("respeita a cota, inclusive com vendas simultâneas", async () => {
    const store = makeStore();
    const p = await reseller(store, 5);
    const results = await Promise.all(Array.from({ length: 4 }, () => store.createOfflineSale(sale(p.id, 2))));
    const ok = results.filter((r) => "order" in r);
    expect(ok).toHaveLength(2); // 2 + 2 = 4; a terceira (6) estouraria a cota de 5
    const last = await store.createOfflineSale(sale(p.id, 2));
    expect(last).toEqual({ error: "quota_exceeded", remaining: 1 });
    expect((await store.getPartnerSummary(p.id))?.issued).toBe(4);
  });

  it("cancelar a venda devolve a cota; revendedor desativado não vende", async () => {
    const store = makeStore();
    const p = await reseller(store, 2);
    const r = await store.createOfflineSale(sale(p.id, 2));
    if (!("order" in r)) throw new Error("esperava venda");
    await store.cancelOrder(r.order.id);
    expect((await store.getPartnerSummary(p.id))?.issued).toBe(0);
    await store.updatePartner(p.id, { active: false });
    expect(await store.createOfflineSale(sale(p.id, 1))).toEqual({ error: "inactive" });
  });

  it("patrocinador: cortesia a R$ 0 mesmo se mandarem preço", async () => {
    const store = makeStore();
    const p = await store.createPartner({ kind: "patrocinador", name: "Loja X", phone: "", quota: 4, accessToken: partnerAccessToken() });
    const r = await store.createOfflineSale({ ...sale(p.id, 4), unitPriceCents: 9999 });
    if (!("order" in r)) throw new Error("esperava cortesia");
    expect(r.order).toMatchObject({ channel: "cortesia", totalCents: 0 });
    expect(r.tickets.every((tk) => tk.lotName === "Cortesia" && tk.priceCents === 0)).toBe(true);
    expect((await store.getStats()).offline.cortesiaTickets).toBe(4);
  });

  it("check-in funciona e repasses abatem o saldo", async () => {
    const store = makeStore();
    const p = await reseller(store);
    const r = await store.createOfflineSale(sale(p.id, 2));
    if (!("order" in r)) throw new Error("esperava venda");
    expect((await store.checkIn(r.tickets[0].id, "Portão 1")).status).toBe("ok");
    expect((await store.checkIn(r.tickets[0].id, "Portão 1")).status).toBe("already_used");
    await store.addPartnerPayment({ partnerId: p.id, amountCents: 5000, note: "pix", createdBy: "Admin" });
    expect(await store.getPartnerSummary(p.id)).toMatchObject({ soldCents: 7000, paidCents: 5000, owedCents: 2000, checkedIn: 1 });
    expect((await store.getStats()).offline).toMatchObject({ receivedCents: 5000, checkedIn: 1 });
    expect((await store.getStats()).checkedIn).toBe(0); // entradas do site ficam separadas
  });

  it("acha parceiro pelo token", async () => {
    const store = makeStore();
    const p = await reseller(store);
    expect((await store.getPartnerByToken(p.accessToken))?.id).toBe(p.id);
    expect(await store.getPartnerByToken("X".repeat(24))).toBeNull();
  });
});

it("tabela do evento continua com 4 lotes", () => {
  expect(EVENT.lots).toHaveLength(4);
});
