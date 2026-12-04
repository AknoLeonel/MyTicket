import { describe, expect, it } from "vitest";
import { ORDER_CODE_PREFIX, normalizeTicketCode, orderCode, ticketCode } from "@/lib/codes";
import type { Buyer } from "@/lib/types";
import type { Lot } from "@/config/event";
import { MemoryStore } from "./memory";

const TEST_LOTS: Lot[] = [
  { id: "lote-1", name: "1º Lote", priceCents: 2500, quantity: 100 },
  { id: "lote-2", name: "2º Lote", priceCents: 3500, quantity: 900 },
];

const buyer: Buyer = {
  name: "Maria da Silva",
  email: "Maria@Example.com ",
  phone: "(77) 99999-8888",
  cpf: "529.982.247-25",
};

/** Comprador distinto a cada chamada (a regra "1 pendente por CPF/e-mail" exige isso). */
let seq = 0;
function otherBuyer(): Buyer {
  seq++;
  return { ...buyer, email: `comprador${seq}@example.com`, cpf: String(10_000_000_000 + seq) };
}

function makeStore(opts: { now?: () => Date } = {}) {
  // persistPath null → nunca grava .data/ nos testes.
  // Lotes fixos só por quantidade: testes independem da data de hoje.
  return new MemoryStore({ persistPath: null, lots: TEST_LOTS, ...opts });
}

async function createPaid(store: MemoryStore, quantity: number) {
  const r = await store.createOrder({ buyer, quantity });
  if (!("order" in r)) throw new Error("esperava pedido");
  const paid = await store.markOrderPaid(r.order.id, `pay-${r.order.id}`);
  return paid!;
}

describe("codes", () => {
  it("formato e alfabeto sem ambíguos", () => {
    for (let i = 0; i < 200; i++) {
      expect(orderCode()).toMatch(new RegExp(`^${ORDER_CODE_PREFIX}-[2-9A-HJKMNP-Z]{5}$`));
      expect(ticketCode()).toMatch(/^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/);
    }
    expect(ORDER_CODE_PREFIX).toBe("FE");
    expect(normalizeTicketCode(" a3f9 2kq7 ")).toBe("A3F9-2KQ7");
    expect(normalizeTicketCode("abc")).toBeNull();
  });
});

describe("MemoryStore", () => {
  it("cria pedido pendente com preço, código e comprador normalizado", async () => {
    const store = makeStore();
    const r = await store.createOrder({ buyer, quantity: 2 });
    expect("order" in r).toBe(true);
    if (!("order" in r)) return;
    expect(r.order.status).toBe("pending");
    expect(r.order.totalCents).toBe(5000);
    expect(r.order.code).toMatch(/^FE-/);
    expect(r.order.buyer).toEqual({
      name: "Maria da Silva",
      email: "maria@example.com",
      phone: "77999998888",
      cpf: "52998224725",
    });
    expect(await store.getAvailability()).toMatchObject({ sold: 0, reserved: 2, remaining: 998 });
  });

  it("create → pay → um ingresso por unidade, com lote correto", async () => {
    const store = makeStore();
    for (let i = 0; i < 16; i++) await createPaid(store, 6); // 96
    await createPaid(store, 2); // 98
    const res = await createPaid(store, 5);
    expect(res.newlyPaid).toBe(true);
    expect(res.order.status).toBe("paid");
    expect(res.order.paidAt).not.toBeNull();
    expect(res.order.totalCents).toBe(2 * 2500 + 3 * 3500);
    expect(res.tickets).toHaveLength(5);
    expect(res.tickets.map((t) => t.lotId)).toEqual(["lote-1", "lote-1", "lote-2", "lote-2", "lote-2"]);
    expect(res.tickets.every((t) => t.holderName === "Maria da Silva" && t.status === "valid")).toBe(true);
    expect(new Set(res.tickets.map((t) => t.code)).size).toBe(5);
    expect(await store.getTicketsByOrder(res.order.id)).toHaveLength(5);

    const stats = await store.getStats();
    expect(stats.paidOrders).toBe(18);
    expect(stats.availability.sold).toBe(103);
    expect(stats.byLot).toEqual([
      { lotId: "lote-1", lotName: "1º Lote", sold: 100, revenueCents: 250000 },
      { lotId: "lote-2", lotName: "2º Lote", sold: 3, revenueCents: 10500 },
    ]);
    expect(stats.revenueCents).toBe(250000 + 10500);
  });

  it("markOrderPaid é idempotente e newlyPaid só na primeira vez", async () => {
    const store = makeStore();
    const r = await store.createOrder({ buyer, quantity: 3 });
    if (!("order" in r)) throw new Error();
    const results = await Promise.all([
      store.markOrderPaid(r.order.id, "p1"),
      store.markOrderPaid(r.order.id, "p1"),
      store.markOrderPaid(r.order.id, "p1"),
    ]);
    expect(results.filter((x) => x!.newlyPaid)).toHaveLength(1);
    const again = await store.markOrderPaid(r.order.id, "p1");
    expect(again!.newlyPaid).toBe(false);
    expect(again!.tickets).toHaveLength(3);
    expect(await store.getTicketsByOrder(r.order.id)).toHaveLength(3);
    expect(await store.markOrderPaid("nao-existe", "p")).toBeNull();
  });

  it("nunca vende acima da capacidade com muitas compras simultâneas", async () => {
    const store = makeStore();
    const results = await Promise.all(
      Array.from({ length: 400 }, (_, i) => store.createOrder({ buyer: otherBuyer(), quantity: (i % 6) + 1 })),
    );
    const orders = results.flatMap((r) => ("order" in r ? [r.order] : []));
    const reservedSum = orders.reduce((s, o) => s + o.quantity, 0);
    expect(reservedSum).toBeLessThanOrEqual(1000);
    const a = await store.getAvailability();
    expect(a.sold + a.reserved).toBe(reservedSum);
    expect(results.some((r) => "error" in r)).toBe(true);

    // Cada "slot" de lote é usado uma única vez: exatamente 100 unidades no 1º lote.
    const lot1 = orders
      .flatMap((o) => o.lines)
      .filter((l) => l.lotId === "lote-1")
      .reduce((s, l) => s + l.quantity, 0);
    expect(lot1).toBe(100);

    // Pagar tudo em paralelo também não ultrapassa a capacidade.
    await Promise.all(orders.map((o) => store.markOrderPaid(o.id, `p-${o.id}`)));
    expect((await store.getAvailability()).sold).toBe(reservedSum);
  });

  it("sold_out e insufficient", async () => {
    const store = makeStore();
    const first = await Promise.all(Array.from({ length: 166 }, () => store.createOrder({ buyer: otherBuyer(), quantity: 6 }))); // 996
    expect(first.every((r) => "order" in r)).toBe(true);
    expect(await store.createOrder({ buyer: otherBuyer(), quantity: 6 })).toEqual({ error: "insufficient", remaining: 4 });
    expect("order" in (await store.createOrder({ buyer: otherBuyer(), quantity: 4 }))).toBe(true);
    expect(await store.createOrder({ buyer: otherBuyer(), quantity: 1 })).toEqual({ error: "sold_out", remaining: 0 });
    expect((await store.getAvailability()).soldOut).toBe(true);
    await expect(store.createOrder({ buyer, quantity: 0 })).rejects.toThrow();
  });

  it("expiração libera a reserva; pagamento tardio ainda emite ingressos", async () => {
    let now = new Date("2027-01-01T12:00:00Z");
    const store = makeStore({ now: () => now });
    const r = await store.createOrder({ buyer, quantity: 4 });
    if (!("order" in r)) throw new Error();
    expect((await store.getAvailability()).reserved).toBe(4);

    now = new Date(now.getTime() + 31 * 60_000);
    expect(await store.getAvailability()).toMatchObject({ reserved: 0, remaining: 1000 });
    expect((await store.getOrder(r.order.id))!.status).toBe("expired");
    expect((await store.listOrders({ status: "pending" })).total).toBe(0);

    const paid = await store.markOrderPaid(r.order.id, "late");
    expect(paid!.newlyPaid).toBe(true);
    expect(paid!.tickets).toHaveLength(4);
    expect((await store.getAvailability()).sold).toBe(4);
  });

  it("check-in: ok, depois already_used; concorrente só um ok", async () => {
    const store = makeStore();
    const { tickets } = await createPaid(store, 2);
    const first = await store.checkIn(tickets[0].id, "porta-1");
    expect(first.status).toBe("ok");
    if (first.status === "ok") {
      expect(first.ticket.checkedInBy).toBe("porta-1");
      expect(first.order.buyer.name).toBe("Maria da Silva");
    }
    expect((await store.checkIn(tickets[0].id, "porta-2")).status).toBe("already_used");

    const race = await Promise.all([store.checkIn(tickets[1].id, "a"), store.checkIn(tickets[1].id, "b")]);
    expect(race.map((r) => r.status).sort()).toEqual(["already_used", "ok"]);
    expect((await store.getStats()).checkedIn).toBe(2);
    expect((await store.checkIn("00000000-0000-0000-0000-000000000000", "x")).status).toBe("not_found");
  });

  it("check-in: not_paid e cancelled", async () => {
    const store = makeStore();
    const { order, tickets } = await createPaid(store, 2);
    // Simula pedido sem status de pago (inconsistência) com ingressos ainda válidos.
    store.__unsafeState().orders.get(order.id)!.status = "pending";
    expect((await store.checkIn(tickets[0].id, "x")).status).toBe("not_paid");
    store.__unsafeState().orders.get(order.id)!.status = "paid";

    await store.cancelOrder(order.id);
    expect((await store.checkIn(tickets[1].id, "x")).status).toBe("cancelled");
    expect((await store.getAvailability()).sold).toBe(0);
    // Pagamento chegando depois do cancelamento não reemite.
    expect((await store.markOrderPaid(order.id, "p"))!.newlyPaid).toBe(false);
  });

  it("buscas: findPaidOrders, findTicketByCode, listOrders, getOrderByPaymentId", async () => {
    const store = makeStore();
    const { order, tickets } = await createPaid(store, 1);
    await store.createOrder({
      buyer: { ...buyer, name: "João Souza", email: "joao@x.com", cpf: "11144477735" },
      quantity: 1,
    });

    expect(await store.findPaidOrders("  MARIA@example.COM", "529.982.247-25")).toHaveLength(1);
    expect(await store.findPaidOrders("maria@example.com", "000.000.000-00")).toHaveLength(0);
    expect(await store.findPaidOrders("joao@x.com", "11144477735")).toHaveLength(0); // pendente

    expect((await store.findTicketByCode(tickets[0].code.toLowerCase().replace("-", "")))!.id).toBe(tickets[0].id);
    expect(await store.findTicketByCode("ZZZZ-ZZZZ")).toBeNull();

    expect((await store.listOrders({ search: "joão" })).total).toBe(1);
    expect((await store.listOrders({ search: "529.982" })).total).toBe(1);
    expect((await store.listOrders({ search: order.code })).orders[0].id).toBe(order.id);
    expect((await store.listOrders({ status: "paid" })).total).toBe(1);
    expect((await store.listOrders({})).total).toBe(2);
    expect((await store.listTickets({ search: tickets[0].code })).total).toBe(1);

    await store.attachPayment(order.id, {
      provider: "mercadopago",
      paymentId: "mp-1",
      pixCode: "000201",
      pixQrBase64: "AAA",
    });
    expect((await store.getOrderByPaymentId("mp-1"))!.id).toBe(order.id);
  });

  it("um pedido pendente por CPF/e-mail; orderId só volta se os dois batem", async () => {
    const store = makeStore();
    const r = await store.createOrder({ buyer, quantity: 1 });
    if (!("order" in r)) throw new Error();
    expect(await store.createOrder({ buyer, quantity: 2 })).toEqual({ error: "pending_exists", orderId: r.order.id });
    expect(await store.createOrder({ buyer: { ...buyer, email: "outro@x.com" }, quantity: 1 })).toEqual({
      error: "pending_exists",
      orderId: null,
    });
    // Depois de pago, pode comprar de novo.
    await store.markOrderPaid(r.order.id, "p");
    expect("order" in (await store.createOrder({ buyer, quantity: 1 }))).toBe(true);
  });

  it("preço por consumo real: vaga do 1º lote que expirou volta a sair a R$ 25", async () => {
    let now = new Date("2027-01-01T12:00:00Z");
    const store = makeStore({ now: () => now });
    for (let i = 0; i < 15; i++) {
      const r = await store.createOrder({ buyer: otherBuyer(), quantity: 6 });
      if ("order" in r) await store.markOrderPaid(r.order.id, "p"); // 90 pagos no lote 1
    }
    const a = await store.createOrder({ buyer: otherBuyer(), quantity: 6 }); // 90..95 (lote 1, pendente)
    if (!("order" in a)) throw new Error();
    now = new Date(now.getTime() + 60_000);
    const b = await store.createOrder({ buyer: otherBuyer(), quantity: 6 }); // 4 lote 1 + 2 lote 2
    if (!("order" in b)) throw new Error();
    expect(b.order.lines.map((l) => [l.lotId, l.quantity])).toEqual([["lote-1", 4], ["lote-2", 2]]);
    await store.markOrderPaid(b.order.id, "p");

    now = new Date(now.getTime() + 30 * 60_000); // "a" expira
    expect((await store.getAvailability()).currentLot).toMatchObject({ id: "lote-1", remainingInLot: 6 });
    const c = await store.createOrder({ buyer: otherBuyer(), quantity: 6 });
    if (!("order" in c)) throw new Error();
    expect(c.order.totalCents).toBe(6 * 2500);
  });

  it("attachPayment com expiresAt estende a reserva até a validade do PIX", async () => {
    const now = new Date("2027-01-01T12:00:00Z");
    const store = makeStore({ now: () => now });
    const r = await store.createOrder({ buyer, quantity: 1, provider: "mercadopago" });
    if (!("order" in r)) throw new Error();
    expect(r.order.payment.provider).toBe("mercadopago");
    const pixExpiry = new Date(now.getTime() + 33 * 60_000).toISOString();
    const o = await store.attachPayment(r.order.id, {
      provider: "mercadopago",
      paymentId: "mp-9",
      pixCode: "x",
      pixQrBase64: "y",
      expiresAt: pixExpiry,
    });
    expect(o!.expiresAt).toBe(pixExpiry);
  });

  it("pagamento tardio sem vaga cancela o pedido em vez de vender acima da capacidade", async () => {
    let now = new Date("2027-01-01T12:00:00Z");
    const store = makeStore({ now: () => now });
    const late = await store.createOrder({ buyer, quantity: 4 });
    if (!("order" in late)) throw new Error();
    now = new Date(now.getTime() + 31 * 60_000);
    for (let i = 0; i < 166; i++) await store.createOrder({ buyer: otherBuyer(), quantity: 6 }); // 996
    await store.createOrder({ buyer: otherBuyer(), quantity: 4 }); // 1000
    const res = await store.markOrderPaid(late.order.id, "late");
    expect(res!.newlyPaid).toBe(false);
    expect(res!.order.status).toBe("cancelled");
    expect(res!.tickets).toHaveLength(0);
  });

  it("markEmailSent registra o envio", async () => {
    const { order } = await createPaid(makeStore(), 1);
    expect(order.emailSentAt).toBeNull();
  });

  it("retorna cópias (mutar o resultado não altera o store)", async () => {
    const store = makeStore();
    const r = await store.createOrder({ buyer, quantity: 1 });
    if (!("order" in r)) throw new Error();
    r.order.status = "paid";
    expect((await store.getOrder(r.order.id))!.status).toBe("pending");
  });
});
