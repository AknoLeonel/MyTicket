import fs from "node:fs";
import path from "node:path";
import { EVENT, TOTAL_CAPACITY, type Lot } from "@/config/event";
import { normalizeTicketCode, orderCode, ticketCode, uuid } from "@/lib/codes";
import { onlyDigits } from "@/lib/format";
import { computeAvailability, priceOrder } from "@/lib/pricing";
import { CORTESIA_LOT_ID, REVENDA_LOT_ID } from "@/lib/partners";
import type {
  AdminStats,
  Availability,
  Buyer,
  CheckInResult,
  Order,
  OrderStatus,
  Partner,
  PartnerKind,
  PartnerPayment,
  PartnerSummary,
  Ticket,
} from "@/lib/types";
import type { CreateOrderOutcome, OfflineSaleOutcome, Store } from "./store";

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

type State = {
  orders: Map<string, Order>;
  tickets: Map<string, Ticket>;
  partners: Map<string, Partner>;
  payments: Map<string, PartnerPayment>;
};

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

  private state: State = { orders: new Map(), tickets: new Map(), partners: new Map(), payments: new Map() };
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
      const raw = JSON.parse(fs.readFileSync(this.persistPath, "utf8")) as {
        orders?: Order[];
        tickets?: Ticket[];
        partners?: Partner[];
        payments?: PartnerPayment[];
      };
      for (const o of raw.orders ?? [])
        this.state.orders.set(o.id, {
          ...o,
          emailSentAt: o.emailSentAt ?? null,
          channel: o.channel ?? "online",
          partnerId: o.partnerId ?? null,
        });
      for (const t of raw.tickets ?? []) this.state.tickets.set(t.id, t);
      for (const p of raw.partners ?? []) this.state.partners.set(p.id, p);
      for (const p of raw.payments ?? []) this.state.payments.set(p.id, p);
    } catch (err) {
      console.warn("[MemoryStore] falha ao carregar dados de dev, iniciando vazio:", (err as Error).message);
    }
  }

  private save() {
    if (!this.persistPath) return;
    try {
      fs.mkdirSync(path.dirname(this.persistPath), { recursive: true });
      const data = {
        orders: [...this.state.orders.values()],
        tickets: [...this.state.tickets.values()],
        partners: [...this.state.partners.values()],
        payments: [...this.state.payments.values()],
      };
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
      if (!this.isOnlineTicket(t)) continue; // revenda/cortesia não ocupam capacidade nem lote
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

  /** Ingresso de pedido do site (revenda/cortesia ficam de fora das contas do site). */
  private isOnlineTicket(t: Ticket): boolean {
    return (this.state.orders.get(t.orderId)?.channel ?? "online") === "online";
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
      payment: { provider: input.provider ?? "mock", paymentId: null, pixCode: null, pixQrBase64: null, checkoutUrl: null },
      expiresAt: new Date(now.getTime() + this.reservationMinutes * 60_000).toISOString(),
      createdAt: now.toISOString(),
      paidAt: null,
      emailSentAt: null,
      channel: "online",
      partnerId: null,
    };
    this.state.orders.set(order.id, order);
    this.save();
    return { order: clone(order) };
  }

  async attachPayment(
    orderId: string,
    payment: {
      provider: Order["payment"]["provider"];
      paymentId: string | null;
      pixCode: string | null;
      pixQrBase64: string | null;
      checkoutUrl?: string | null;
      expiresAt?: string;
    },
  ): Promise<Order | null> {
    const o = this.state.orders.get(orderId);
    if (!o) return null;
    const { expiresAt, checkoutUrl, ...rest } = payment;
    o.payment = { ...rest, checkoutUrl: checkoutUrl ?? null };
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
    const offline = { revendaTickets: 0, revendaCents: 0, cortesiaTickets: 0, receivedCents: 0, checkedIn: 0 };
    for (const p of this.state.payments.values()) offline.receivedCents += p.amountCents;
    for (const o of this.state.orders.values()) {
      if (o.channel !== "online") continue;
      if (o.status === "paid") {
        paidOrders++;
        revenueCents += o.totalCents;
      } else if (o.status === "pending") pendingOrders++;
    }
    let checkedIn = 0;
    const byLot = this.lots.map((l) => ({ lotId: l.id, lotName: l.name, sold: 0, revenueCents: 0 }));
    for (const t of this.state.tickets.values()) {
      if (!this.isOnlineTicket(t)) {
        if (t.status === "used") offline.checkedIn++;
        if (t.status === "cancelled") continue;
        if (t.lotId === CORTESIA_LOT_ID) offline.cortesiaTickets++;
        else {
          offline.revendaTickets++;
          offline.revendaCents += t.priceCents;
        }
        continue;
      }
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
      offline,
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

  // ------------------------------------------------------------------ parceiros

  async createPartner(input: { kind: PartnerKind; name: string; phone: string; quota: number; accessToken: string }) {
    const p: Partner = {
      id: uuid(),
      kind: input.kind,
      name: input.name.trim().replace(/\s+/g, " "),
      phone: onlyDigits(input.phone),
      quota: input.quota,
      accessToken: input.accessToken,
      active: true,
      createdAt: this.now().toISOString(),
    };
    this.state.partners.set(p.id, p);
    this.save();
    return clone(p);
  }

  async updatePartner(id: string, patch: Partial<Pick<Partner, "name" | "phone" | "quota" | "active" | "accessToken">>) {
    const p = this.state.partners.get(id);
    if (!p) return null;
    if (patch.name !== undefined) p.name = patch.name.trim().replace(/\s+/g, " ");
    if (patch.phone !== undefined) p.phone = onlyDigits(patch.phone);
    if (patch.quota !== undefined) p.quota = patch.quota;
    if (patch.active !== undefined) p.active = patch.active;
    if (patch.accessToken !== undefined) p.accessToken = patch.accessToken;
    this.save();
    return clone(p);
  }

  async getPartnerByToken(token: string) {
    for (const p of this.state.partners.values()) if (p.accessToken === token) return clone(p);
    return null;
  }

  private summaryOf(p: Partner): PartnerSummary {
    let issued = 0;
    let soldCents = 0;
    let checkedIn = 0;
    for (const o of this.state.orders.values()) {
      if (o.partnerId !== p.id) continue;
      for (const t of this.ticketsOf(o.id)) {
        if (t.status === "used") checkedIn++;
        if (t.status === "cancelled") continue;
        issued++;
        soldCents += t.priceCents;
      }
    }
    let paidCents = 0;
    for (const pay of this.state.payments.values()) if (pay.partnerId === p.id) paidCents += pay.amountCents;
    return { partner: clone(p), issued, soldCents, paidCents, owedCents: soldCents - paidCents, checkedIn };
  }

  async getPartnerSummary(id: string) {
    const p = this.state.partners.get(id);
    return p ? this.summaryOf(p) : null;
  }

  async listPartnerSummaries() {
    return [...this.state.partners.values()]
      .sort((a, b) => b.kind.localeCompare(a.kind) || a.name.localeCompare(b.name, "pt-BR"))
      .map((p) => this.summaryOf(p));
  }

  async listPartnerSales(partnerId: string, opts: { limit?: number } = {}) {
    return [...this.state.orders.values()]
      .filter((o) => o.partnerId === partnerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, opts.limit ?? 200)
      .map((o) => ({ order: clone(o), tickets: clone(this.ticketsOf(o.id)) }));
  }

  async createOfflineSale(input: {
    partnerId: string;
    buyerName: string;
    buyerPhone: string;
    quantity: number;
    unitPriceCents: number;
    lotName: string;
  }): Promise<OfflineSaleOutcome> {
    const { quantity } = input;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) throw new Error(`Quantidade inválida: ${quantity}`);
    // ---- seção crítica: nada de await daqui até o fim ----
    const p = this.state.partners.get(input.partnerId);
    if (!p) return { error: "partner_not_found" };
    if (!p.active) return { error: "inactive" };
    const remaining = Math.max(0, p.quota - this.summaryOf(p).issued);
    if (quantity > remaining) return { error: "quota_exceeded", remaining };

    const cortesia = p.kind === "patrocinador";
    const unit = cortesia ? 0 : input.unitPriceCents;
    const lotId = cortesia ? CORTESIA_LOT_ID : REVENDA_LOT_ID;
    const lotName = cortesia ? "Cortesia" : input.lotName;
    const now = this.now().toISOString();
    let code = orderCode();
    const usedOrderCodes = new Set([...this.state.orders.values()].map((o) => o.code));
    while (usedOrderCodes.has(code)) code = orderCode();

    const order: Order = {
      id: uuid(),
      code,
      buyer: { name: input.buyerName.trim().replace(/\s+/g, " "), email: "", phone: onlyDigits(input.buyerPhone), cpf: "" },
      quantity,
      lines: [{ lotId, lotName, unitPriceCents: unit, quantity }],
      totalCents: unit * quantity,
      status: "paid",
      payment: { provider: "manual", paymentId: null, pixCode: null, pixQrBase64: null, checkoutUrl: null },
      expiresAt: now,
      createdAt: now,
      paidAt: now,
      emailSentAt: null,
      channel: cortesia ? "cortesia" : "revenda",
      partnerId: p.id,
    };
    this.state.orders.set(order.id, order);
    const usedCodes = new Set([...this.state.tickets.values()].map((t) => t.code));
    const tickets: Ticket[] = [];
    for (let i = 0; i < quantity; i++) {
      let tcode = ticketCode();
      while (usedCodes.has(tcode)) tcode = ticketCode();
      usedCodes.add(tcode);
      const t: Ticket = {
        id: uuid(),
        orderId: order.id,
        code: tcode,
        holderName: order.buyer.name,
        lotId,
        lotName,
        priceCents: unit,
        status: "valid",
        checkedInAt: null,
        checkedInBy: null,
        createdAt: now,
      };
      this.state.tickets.set(t.id, t);
      tickets.push(t);
    }
    this.save();
    return { order: clone(order), tickets: clone(tickets) };
  }

  async addPartnerPayment(input: { partnerId: string; amountCents: number; note: string; createdBy: string }) {
    if (!this.state.partners.has(input.partnerId)) return null;
    const pay: PartnerPayment = {
      id: uuid(),
      partnerId: input.partnerId,
      amountCents: input.amountCents,
      note: input.note.trim().slice(0, 200),
      createdBy: input.createdBy,
      createdAt: this.now().toISOString(),
    };
    this.state.payments.set(pay.id, pay);
    this.save();
    return clone(pay);
  }

  async listPartnerPayments(partnerId: string) {
    return [...this.state.payments.values()]
      .filter((p) => p.partnerId === partnerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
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
