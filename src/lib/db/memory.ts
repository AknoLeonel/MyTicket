import fs from "node:fs";
import path from "node:path";
import { EVENT, TOTAL_CAPACITY, type Lot } from "@/config/event";
import { normalizeTicketCode, orderCode, ticketCode, uuid } from "@/lib/codes";
import { onlyDigits } from "@/lib/format";
import { computeAvailability, priceOrder } from "@/lib/pricing";
import type { AdminStats, Availability, Buyer, CheckInResult, Order, OrderStatus, Ticket } from "@/lib/types";
import type { CreateOrderOutcome, Store } from "./store";

/**
 * Store em memória — modo demo / desenvolvimento / testes.
 *
 * Atomicidade: o JavaScript roda numa única thread e NENHUM método abaixo faz
 * `await` entre ler e gravar o estado. Cada operação crítica (createOrder,
 * markOrderPaid, checkIn) é, portanto, uma seção crítica indivisível — mesmo
 * com várias requisições simultâneas (Promise.all) não há venda acima da
 * capacidade nem check-in duplo.
 *
 * Persistência (somente dev): se `persistPath` estiver definido, o estado é
 * carregado/salvo num JSON (sync, tolerante a erro) para que os dados de demo
 * sobrevivam a reinícios do `next dev`. Em produção fica só em memória.
 */

export type MemoryStoreOptions = {
  /** Caminho do JSON de persistência. `null` desliga. Padrão: <cwd>/.data/dev-db.json fora de produção/testes. */
  persistPath?: string | null;
  /** Relógio injetável (testes de expiração). */
  now?: () => Date;
  /** Lotes (padrão: EVENT.lots). */
  lots?: readonly Lot[];
  /** Capacidade total (padrão: EVENT.capacity, ou a soma dos lotes quando `lots` é informado). */
  capacity?: number;
  reservationMinutes?: number;
};

type State = { orders: Map<string, Order>; tickets: Map<string, Ticket> };

/** Normaliza dados do comprador antes de gravar (e-mail minúsculo, só dígitos em CPF/telefone). */
export function normalizeBuyer(b: Buyer): Buyer {
  return {
    name: b.name.trim().replace(/\s+/g, " "),
    email: b.email.trim().toLowerCase(),
    phone: onlyDigits(b.phone),
    cpf: onlyDigits(b.cpf),
  };
}

function defaultPersistPath(): string | null {
  const envName = process.env.NODE_ENV;
  if (envName === "production" || envName === "test" || process.env.VITEST) return null;
  return path.join(process.cwd(), ".data", "dev-db.json");
}

const clone = <T>(v: T): T => structuredClone(v);

export class MemoryStore implements Store {
  readonly kind = "memory" as const;

  private state: State = { orders: new Map(), tickets: new Map() };
  private readonly persistPath: string | null;
  private readonly now: () => Date;
  private readonly lots: readonly Lot[];
  private readonly capacity: number;
  private readonly reservationMinutes: number;

  constructor(opts: MemoryStoreOptions = {}) {
    this.persistPath = opts.persistPath === undefined ? defaultPersistPath() : opts.persistPath;
    this.now = opts.now ?? (() => new Date());
    this.lots = opts.lots ?? EVENT.lots;
    this.capacity =
      opts.capacity ??
      (opts.lots && opts.lots.every((l) => typeof l.quantity === "number")
        ? opts.lots.reduce((s, l) => s + (l.quantity ?? 0), 0)
        : TOTAL_CAPACITY);
    this.reservationMinutes = opts.reservationMinutes ?? EVENT.reservationMinutes;
    this.load();
  }

  // ------------------------------------------------------------------ persistência

  private load() {
    if (!this.persistPath) return;
    try {
      if (!fs.existsSync(this.persistPath)) return;
      const raw = JSON.parse(fs.readFileSync(this.persistPath, "utf8")) as { orders?: Order[]; tickets?: Ticket[] };
      for (const o of raw.orders ?? []) this.state.orders.set(o.id, { ...o, emailSentAt: o.emailSentAt ?? null });
      for (const t of raw.tickets ?? []) this.state.tickets.set(t.id, t);
    } catch (err) {
      console.warn("[MemoryStore] falha ao carregar dados de dev, iniciando vazio:", (err as Error).message);
    }
  }

  private save() {
    if (!this.persistPath) return;
    try {
      fs.mkdirSync(path.dirname(this.persistPath), { recursive: true });
      const data = { orders: [...this.state.orders.values()], tickets: [...this.state.tickets.values()] };
      fs.writeFileSync(this.persistPath, JSON.stringify(data));
    } catch (err) {
      console.warn("[MemoryStore] falha ao salvar dados de dev:", (err as Error).message);
    }
  }

  // ------------------------------------------------------------------ internos (síncronos)

  /** Pendentes vencidos viram "expired". Chamado no início de toda operação. */
  private sweepExpired() {
    const nowMs = this.now().getTime();
    let changed = false;
    for (const o of this.state.orders.values()) {
      if (o.status === "pending" && Date.parse(o.expiresAt) <= nowMs) {
        o.status = "expired";
        changed = true;
      }
    }
    if (changed) this.save();
  }

  /**
   * sold = ingressos válidos/usados; reserved = pendentes dentro do prazo;
   * usage = consumo real por lote (emitidos + linhas dos pendentes) → base do preço.
   */
  private counts() {
    const usage: Record<string, number> = {};
    for (const l of this.lots) usage[l.id] = 0;
    let sold = 0;
    for (const t of this.state.tickets.values()) {
      if (t.status === "cancelled") continue;
      sold++;
      usage[t.lotId] = (usage[t.lotId] ?? 0) + 1;
    }
    let reserved = 0;
    for (const o of this.state.orders.values()) {
      if (o.status !== "pending") continue;
      reserved += o.quantity;
      for (const line of o.lines) usage[line.lotId] = (usage[line.lotId] ?? 0) + line.quantity;
    }
    return { sold, reserved, usage };
  }

  private pricingOpts() {
    return { capacity: this.capacity, now: this.now() };
  }

  private ticketsOf(orderId: string): Ticket[] {
    return [...this.state.tickets.values()].filter((t) => t.orderId === orderId);
  }

  // ------------------------------------------------------------------ Store

  async getAvailability(): Promise<Availability> {
    this.sweepExpired();
    const { sold, reserved, usage } = this.counts();
    return computeAvailability(sold, reserved, this.lots, usage, this.pricingOpts());
  }

  async createOrder(input: {
    buyer: Buyer;
    quantity: number;
    provider?: Order["payment"]["provider"];
  }): Promise<CreateOrderOutcome> {
    const { quantity } = input;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      throw new Error(`Quantidade inválida: ${quantity}`);
    }
    // ---- seção crítica: nada de await daqui até o fim ----
    this.sweepExpired();
    const buyer = normalizeBuyer(input.buyer);

    // Um pedido pendente por CPF/e-mail: impede que poucos clientes segurem o estoque.
    for (const o of this.state.orders.values()) {
      if (o.status !== "pending") continue;
      const sameCpf = o.buyer.cpf === buyer.cpf;
      const sameEmail = o.buyer.email === buyer.email;
      if (sameCpf || sameEmail) {
        return { error: "pending_exists" as const, orderId: sameCpf && sameEmail ? o.id : null };
      }
    }

    const { sold, reserved, usage } = this.counts();
    const capacity = this.capacity;
    const remaining = Math.max(0, capacity - sold - reserved);
    if (remaining === 0) return { error: "sold_out" as const, remaining: 0 };
    if (quantity > remaining) return { error: "insufficient" as const, remaining };

    const priced = priceOrder(usage, quantity, this.lots, this.pricingOpts());
    if (!priced) return { error: "insufficient" as const, remaining };

    const now = this.now();
    let code = orderCode();
    const used = new Set([...this.state.orders.values()].map((o) => o.code));
    while (used.has(code)) code = orderCode();

    const order: Order = {
      id: uuid(),
      code,
      buyer,
      quantity,
      lines: priced.lines,
      totalCents: priced.totalCents,
      status: "pending",
      payment: { provider: input.provider ?? "mock", paymentId: null, pixCode: null, pixQrBase64: null },
      expiresAt: new Date(now.getTime() + this.reservationMinutes * 60_000).toISOString(),
      createdAt: now.toISOString(),
      paidAt: null,
      emailSentAt: null,
    };
    this.state.orders.set(order.id, order);
    this.save();
    return { order: clone(order) };
  }

  async attachPayment(
    orderId: string,
    payment: {
      provider: Order["payment"]["provider"];
      paymentId: string;
      pixCode: string;
      pixQrBase64: string;
      expiresAt?: string;
    },
  ): Promise<Order | null> {
    const o = this.state.orders.get(orderId);
    if (!o) return null;
    const { expiresAt, ...rest } = payment;
    o.payment = { ...rest };
    // A reserva nunca acaba antes do PIX (só estende, e só pedidos pendentes).
    if (expiresAt && o.status === "pending" && Date.parse(expiresAt) > Date.parse(o.expiresAt)) {
      o.expiresAt = new Date(Date.parse(expiresAt)).toISOString();
    }
    this.save();
    return clone(o);
  }

  async markEmailSent(orderId: string): Promise<void> {
    const o = this.state.orders.get(orderId);
    if (!o) return;
    o.emailSentAt = this.now().toISOString();
    this.save();
  }

  async getOrder(orderId: string): Promise<Order | null> {
    this.sweepExpired();
    const o = this.state.orders.get(orderId);
    return o ? clone(o) : null;
  }

  async getOrderByPaymentId(paymentId: string): Promise<Order | null> {
    this.sweepExpired();
    for (const o of this.state.orders.values()) if (o.payment.paymentId === paymentId) return clone(o);
    return null;
  }

  async markOrderPaid(orderId: string, paymentId: string): ReturnType<Store["markOrderPaid"]> {
    // ---- seção crítica ----
    this.sweepExpired();
    const o = this.state.orders.get(orderId);
    if (!o) return null;

    // Já pago (ou cancelado = estado terminal): idempotente, não emite nada novo.
    if (o.status === "paid" || o.status === "cancelled") {
      return { order: clone(o), tickets: clone(this.ticketsOf(o.id)), newlyPaid: false };
    }

    // expired: as vagas já foram liberadas. Só emite se ainda couber na capacidade;
    // senão cancela (estorno manual) em vez de vender acima do limite (regra 2 do Store).
    if (o.status === "expired") {
      const { sold, reserved } = this.counts();
      const capacity = this.capacity;
      if (sold + reserved + o.quantity > capacity) {
        o.status = "cancelled";
        o.payment.paymentId = o.payment.paymentId ?? paymentId;
        this.save();
        return { order: clone(o), tickets: [], newlyPaid: false };
      }
    }

    // pending OU expired com vaga: o cliente pagou → emite os ingressos.
    const now = this.now().toISOString();
    o.status = "paid";
    o.paidAt = now;
    o.payment.paymentId = o.payment.paymentId ?? paymentId;

    const usedCodes = new Set([...this.state.tickets.values()].map((t) => t.code));
    const tickets: Ticket[] = [];
    for (const line of o.lines) {
      for (let i = 0; i < line.quantity; i++) {
        let code = ticketCode();
        while (usedCodes.has(code)) code = ticketCode();
        usedCodes.add(code);
        const t: Ticket = {
          id: uuid(),
          orderId: o.id,
          code,
          holderName: o.buyer.name,
          lotId: line.lotId,
          lotName: line.lotName,
          priceCents: line.unitPriceCents,
          status: "valid",
          checkedInAt: null,
          checkedInBy: null,
          createdAt: now,
        };
        this.state.tickets.set(t.id, t);
        tickets.push(t);
      }
    }
    this.save();
    return { order: clone(o), tickets: clone(tickets), newlyPaid: true };
  }

  async cancelOrder(orderId: string): Promise<Order | null> {
    const o = this.state.orders.get(orderId);
    if (!o) return null;
    o.status = "cancelled";
    // Ingressos já usados ficam como histórico; os válidos são cancelados.
    for (const t of this.ticketsOf(o.id)) if (t.status === "valid") t.status = "cancelled";
    this.save();
    return clone(o);
  }

  async getTicketsByOrder(orderId: string): Promise<Ticket[]> {
    return clone(this.ticketsOf(orderId));
  }

  async getTicket(ticketId: string): Promise<{ ticket: Ticket; order: Order } | null> {
    this.sweepExpired();
    const t = this.state.tickets.get(ticketId);
    if (!t) return null;
    const o = this.state.orders.get(t.orderId);
    if (!o) return null;
    return { ticket: clone(t), order: clone(o) };
  }

  async findPaidOrders(email: string, cpf: string): Promise<Order[]> {
    const e = email.trim().toLowerCase();
    const c = onlyDigits(cpf);
    if (!e || !c) return [];
    return [...this.state.orders.values()]
      .filter((o) => o.status === "paid" && o.buyer.email.toLowerCase() === e && o.buyer.cpf === c)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  async checkIn(ticketId: string, operator: string): Promise<CheckInResult> {
    // ---- seção crítica: ler e marcar "used" sem await no meio ----
    const t = this.state.tickets.get(ticketId);
    if (!t) return { status: "not_found" };
    const o = this.state.orders.get(t.orderId);
    if (t.status === "cancelled") return { status: "cancelled", ticket: clone(t) };
    if (!o || o.status !== "paid") return { status: "not_paid", ticket: clone(t) };
    const orderInfo = { id: o.id, code: o.code, buyer: clone(o.buyer) };
    if (t.status === "used") return { status: "already_used", ticket: clone(t), order: orderInfo };

    t.status = "used";
    t.checkedInAt = this.now().toISOString();
    t.checkedInBy = operator;
    this.save();
    return { status: "ok", ticket: clone(t), order: orderInfo };
  }

  async findTicketByCode(code: string): Promise<Ticket | null> {
    const norm = normalizeTicketCode(code);
    if (!norm) return null;
    for (const t of this.state.tickets.values()) if (t.code === norm) return clone(t);
    return null;
  }

  async getStats(): Promise<AdminStats> {
    this.sweepExpired();
    const { sold, reserved, usage } = this.counts();
    let revenueCents = 0;
    let paidOrders = 0;
    let pendingOrders = 0;
    for (const o of this.state.orders.values()) {
      if (o.status === "paid") {
        paidOrders++;
        revenueCents += o.totalCents;
      } else if (o.status === "pending") pendingOrders++;
    }
    let checkedIn = 0;
    const byLot = this.lots.map((l) => ({ lotId: l.id, lotName: l.name, sold: 0, revenueCents: 0 }));
    for (const t of this.state.tickets.values()) {
      if (t.status === "used") checkedIn++;
      if (t.status === "cancelled") continue;
      let row = byLot.find((r) => r.lotId === t.lotId);
      if (!row) byLot.push((row = { lotId: t.lotId, lotName: t.lotName, sold: 0, revenueCents: 0 }));
      row.sold++;
      row.revenueCents += t.priceCents;
    }
    return {
      availability: computeAvailability(sold, reserved, this.lots, usage, this.pricingOpts()),
      revenueCents,
      paidOrders,
      pendingOrders,
      checkedIn,
      byLot,
    };
  }

  async listOrders(opts: { status?: OrderStatus; search?: string; limit?: number; offset?: number }) {
    this.sweepExpired();
    const q = opts.search?.trim().toLowerCase() ?? "";
    const digits = onlyDigits(q);
    const all = [...this.state.orders.values()]
      .filter((o) => !opts.status || o.status === opts.status)
      .filter((o) => {
        if (!q) return true;
        return (
          o.buyer.name.toLowerCase().includes(q) ||
          o.buyer.email.toLowerCase().includes(q) ||
          o.code.toLowerCase().includes(q) ||
          // Só busca por CPF quando o termo é numérico (evita "1" casar com tudo).
          (digits.length >= 3 && digits === q.replace(/[.\-\s]/g, "") && o.buyer.cpf.includes(digits))
        );
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const offset = opts.offset ?? 0;
    const limit = opts.limit ?? 50;
    return { orders: all.slice(offset, offset + limit).map(clone), total: all.length };
  }

  async listTickets(opts: { search?: string; limit?: number; offset?: number }) {
    const q = opts.search?.trim().toLowerCase() ?? "";
    const all = [...this.state.tickets.values()]
      .filter((t) => !q || t.code.toLowerCase().includes(q) || t.holderName.toLowerCase().includes(q))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.code.localeCompare(b.code));
    const offset = opts.offset ?? 0;
    const limit = opts.limit ?? 50;
    return { tickets: all.slice(offset, offset + limit).map(clone), total: all.length };
  }

  // ------------------------------------------------------------------ apenas testes

  /** Acesso direto ao estado — SOMENTE para testes (não faz parte do contrato Store). */
  __unsafeState(): State {
    return this.state;
  }
}

const GLOBAL_KEY = Symbol.for("myticket.memoryStore");
type GlobalWithStore = typeof globalThis & { [GLOBAL_KEY]?: MemoryStore };

/** Singleton no globalThis: sobrevive ao HMR do Next em dev. */
export function getMemoryStore(): MemoryStore {
  const g = globalThis as GlobalWithStore;
  return (g[GLOBAL_KEY] ??= new MemoryStore());
}
