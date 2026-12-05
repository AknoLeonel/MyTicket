import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getStore } from "@/lib/db";
import { confirmInfinitePayPayment } from "@/lib/orders/service";
import type { Buyer, Order } from "@/lib/types";
import { buildLinkBody } from "./infinitepay";

let seq = 0;
function buyer(): Buyer {
  seq++;
  return { name: "Maria da Silva", email: `ip${seq}@example.com`, phone: "77999998888", cpf: String(20_000_000_000 + seq) };
}

async function newOrder(quantity = 2): Promise<Order> {
  const res = await getStore().createOrder({ buyer: buyer(), quantity, provider: "infinitepay" });
  if (!("order" in res)) throw new Error(`createOrder: ${res.error}`);
  return res.order;
}

function mockFetch(body: unknown, status = 200) {
  const fn = vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
  vi.stubGlobal("fetch", fn);
  return fn;
}

beforeEach(() => {
  process.env.INFINITEPAY_HANDLE = "$PsmTicket";
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.INFINITEPAY_HANDLE;
});

describe("InfinitePay: link de pagamento", () => {
  it("monta itens em centavos, order_nsu = id do pedido e volta para a página do pedido", async () => {
    const order = await newOrder(2);
    const body = buildLinkBody(order, { handle: "psmticket", siteUrl: "https://www.psmticket.com.br", withOptions: false });
    expect(body.handle).toBe("psmticket");
    expect(body.order_nsu).toBe(order.id);
    expect(body.items.reduce((s, i) => s + i.price * i.quantity, 0)).toBe(order.totalCents);
    expect(body.redirect_url).toBe(`https://www.psmticket.com.br/pedido/${order.id}`);
    expect(body.webhook_url).toBe("https://www.psmticket.com.br/api/webhooks/infinitepay");
    expect(body.customer).toMatchObject({ email: order.buyer.email, phone_number: "+5577999998888" });
    expect("options" in body).toBe(false);
  });

  it("sem https não manda webhook; com chave manda prazo e pagamento único", async () => {
    const order = await newOrder(1);
    const local = buildLinkBody(order, { handle: "x", siteUrl: "http://localhost:3000", withOptions: true });
    expect("webhook_url" in local).toBe(false);
    expect(local.options).toEqual({ single_payment: true, valid_until: new Date(order.expiresAt).toISOString() });
  });
});

describe("InfinitePay: conferência do pagamento", () => {
  it("pago e com valor certo → emite os ingressos", async () => {
    const order = await newOrder(2);
    const fetchFn = mockFetch({ success: true, paid: true, amount: order.totalCents, paid_amount: order.totalCents, capture_method: "pix" });
    const res = await confirmInfinitePayPayment(order, { transactionNsu: "tx-123", slug: "abc123" });
    expect(res.paid).toBe(true);
    expect(res.order.status).toBe("paid");
    expect(res.order.payment.paymentId).toBe("tx-123");
    expect(await getStore().getTicketsByOrder(order.id)).toHaveLength(2);

    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.checkout.infinitepay.io/payment_check");
    expect(JSON.parse(String(init.body))).toEqual({
      handle: "psmticket",
      order_nsu: order.id,
      transaction_nsu: "tx-123",
      slug: "abc123",
    });
  });

  it("não pago → continua pendente", async () => {
    const order = await newOrder(1);
    mockFetch({ success: true, paid: false });
    const res = await confirmInfinitePayPayment(order, { transactionNsu: "tx-1", slug: "s1" });
    expect(res.paid).toBe(false);
    expect((await getStore().getOrder(order.id))?.status).toBe("pending");
  });

  it("valor menor que o pedido → não emite", async () => {
    const order = await newOrder(2);
    mockFetch({ success: true, paid: true, amount: order.totalCents - 100 });
    const res = await confirmInfinitePayPayment(order, { transactionNsu: "tx-2", slug: "s2" });
    expect(res.paid).toBe(false);
    expect((await getStore().getOrder(order.id))?.status).toBe("pending");
  });

  it("parâmetros estranhos nem chegam na InfinitePay", async () => {
    const order = await newOrder(1);
    const fetchFn = mockFetch({ success: true, paid: true, amount: order.totalCents });
    const res = await confirmInfinitePayPayment(order, { transactionNsu: "tx 3", slug: "../x" });
    expect(res.paid).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("erro 5xx da InfinitePay lança (webhook responde 500 e ela reenvia)", async () => {
    const order = await newOrder(1);
    mockFetch({}, 503);
    await expect(confirmInfinitePayPayment(order, { transactionNsu: "tx-4", slug: "s4" })).rejects.toThrow();
  });
});
