import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { EVENT, TOTAL_CAPACITY } from "@/config/event";
import { normalizeTicketCode, orderCode, ticketCode } from "@/lib/codes";
import { env } from "@/lib/env";
import { onlyDigits } from "@/lib/format";
import { activeLots, computeAvailability } from "@/lib/pricing";
import type {
  AdminStats,
  Availability,
  Buyer,
  CheckInResult,
  LotLine,
  Order,
  OrderStatus,
  Partner,
  PartnerKind,
  PartnerPayment,
  PartnerSummary,
  Ticket,
  TicketStatus,
} from "@/lib/types";
import { normalizeBuyer } from "./memory";
import type { CreateOrderOutcome, OfflineSaleOutcome, Store } from "./store";

/**
 * Store de produção: Postgres no Supabase.
 *
 * - Usa a chave SERVICE ROLE (ignora RLS). Este arquivo é "server-only":
 *   a chave nunca chega ao browser.
 * - Toda regra que precisa de atomicidade roda dentro de funções SQL
 *   (supabase/migrations/0001_init.sql) chamadas via rpc().
 * - Códigos curtos (pedido/ingresso) são gerados AQUI no TypeScript (mesmo
 *   alfabeto de src/lib/codes.ts) e enviados para o SQL. Em caso de colisão
 *   do UNIQUE (erro 23505) a chamada é repetida com códigos novos.
 * - Linhas do banco são snake_case → convertidas para os tipos camelCase.
 */

const MAX_CODE_RETRIES = 5;

// ---------------------------------------------------------------- linhas do banco

type OrderRow = {
  id: string;
  code: string;
  buyer_name: string;
  buyer_email: string;
  buyer_phone: string;
  buyer_cpf: string;
  quantity: number;
  lines: LotLine[];
  total_cents: number;
  status: OrderStatus;
  payment_provider: Order["payment"]["provider"];
  payment_id: string | null;
  pix_code: string | null;
  pix_qr_base64: string | null;
  /** Coluna da migração 0004 (ausente antes dela). */
  checkout_url?: string | null;
  expires_at: string;
  created_at: string;
  paid_at: string | null;
  email_sent_at: string | null;
  channel?: Order["channel"] | null;
  partner_id?: string | null;
};

type PartnerRow = {
  id: string;
  kind: PartnerKind;
  name: string;
  phone: string;
  quota: number;
  access_token: string;
  active: boolean;
  created_at: string;
};

type PaymentRow = {
  id: string;
  partner_id: string;
  amount_cents: number;
  note: string;
  created_by: string;
  created_at: string;
};

type TicketRow = {
  id: string;
  order_id: string;
  position: number;
  code: string;
  holder_name: string;
  lot_id: string;
  lot_name: string;
  price_cents: number;
  status: TicketStatus;
  checked_in_at: string | null;
  checked_in_by: string | null;
  created_at: string;
};

/** Timestamps do Postgres ("2026-12-04 10:00:00.123+00") → ISO padrão do JS. */
const iso = (v: string) => new Date(v).toISOString();
const isoOrNull = (v: string | null) => (v ? iso(v) : null);

function toOrder(r: OrderRow): Order {
  const expiresAt = iso(r.expires_at);
  // Pendente vencido é exibido como "expired" mesmo antes da limpeza preguiçosa no banco.
  const status: OrderStatus = r.status === "pending" && Date.parse(expiresAt) <= Date.now() ? "expired" : r.status;
  return {
    id: r.id,
    code: r.code,
    buyer: { name: r.buyer_name, email: r.buyer_email, phone: r.buyer_phone, cpf: r.buyer_cpf },
    quantity: r.quantity,
    lines: (r.lines ?? []).map((l) => ({
      lotId: l.lotId,
      lotName: l.lotName,
      unitPriceCents: Number(l.unitPriceCents),
      quantity: Number(l.quantity),
    })),
    totalCents: r.total_cents,
    status,
    payment: {
      provider: r.payment_provider,
      paymentId: r.payment_id,
      pixCode: r.pix_code,
      pixQrBase64: r.pix_qr_base64,
      checkoutUrl: r.checkout_url ?? null,
    },
    expiresAt,
    createdAt: iso(r.created_at),
    paidAt: isoOrNull(r.paid_at),
    emailSentAt: isoOrNull(r.email_sent_at ?? null),
    channel: r.channel ?? "online",
    partnerId: r.partner_id ?? null,
  };
}

function toPartner(r: PartnerRow): Partner {
  return {
    id: r.id,
    kind: r.kind,
    name: r.name,
    phone: r.phone ?? "",
    quota: Number(r.quota),
    accessToken: r.access_token,
    active: Boolean(r.active),
    createdAt: iso(r.created_at),
  };
}

function toPayment(r: PaymentRow): PartnerPayment {
  return {
    id: r.id,
    partnerId: r.partner_id,
    amountCents: Number(r.amount_cents),
    note: r.note ?? "",
    createdBy: r.created_by ?? "",
    createdAt: iso(r.created_at),
  };
}

type SummaryRow = { partner: PartnerRow; issued: number; sold_cents: number; paid_cents: number; checked_in: number };

function toSummary(r: SummaryRow): PartnerSummary {
  const soldCents = Number(r.sold_cents);
  const paidCents = Number(r.paid_cents);
  return {
    partner: toPartner(r.partner),
    issued: Number(r.issued),
    soldCents,
    paidCents,
    owedCents: soldCents - paidCents,
    checkedIn: Number(r.checked_in),
  };
}

function toTicket(r: TicketRow): Ticket {
  return {
    id: r.id,
    orderId: r.order_id,
    code: r.code,
    holderName: r.holder_name,
    lotId: r.lot_id,
    lotName: r.lot_name,
    priceCents: r.price_cents,
    status: r.status,
    checkedInAt: isoOrNull(r.checked_in_at),
    checkedInBy: r.checked_in_by,
    createdAt: iso(r.created_at),
  };
}

/** used_by_lot do SQL (jsonb) → números; null/ausente → consumo empacotado. */
function toUsage(raw: Record<string, number> | null | undefined): Record<string, number> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) out[k] = Number(v) || 0;
  return out;
}

type PgError = { code?: string; message: string };
const isUniqueViolation = (e: PgError | null) => e?.code === "23505";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(op: string, e: PgError): never {
  // Mensagem do Postgres não contém dados do comprador (só nomes de constraint/função).
  throw new Error(`[SupabaseStore] ${op}: ${e.message}`);
}

/** Remove caracteres especiais da sintaxe de filtros do PostgREST (.or); os valores vão entre aspas. */
function sanitizeSearch(q: string): string {
  return q.replace(/[,()*%\\"':]/g, " ").trim().slice(0, 80);
}

// ---------------------------------------------------------------- store

export class SupabaseStore implements Store {
  readonly kind = "supabase" as const;
  private readonly db: SupabaseClient;

  constructor(client?: SupabaseClient) {
    this.db =
      client ??
      createClient(env.supabaseUrl()!, env.supabaseServiceRoleKey()!, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
  }

  async getAvailability(): Promise<Availability> {
    const { data, error } = await this.db.rpc("get_inventory");
    if (error) fail("get_inventory", error);
    const row = (Array.isArray(data) ? data[0] : data) as
      | { sold: number; reserved: number; used_by_lot: Record<string, number> | null }
      | undefined;
    return computeAvailability(Number(row?.sold ?? 0), Number(row?.reserved ?? 0), EVENT.lots, toUsage(row?.used_by_lot), { capacity: TOTAL_CAPACITY });
  }

  async createOrder(input: {
    buyer: Buyer;
    quantity: number;
    provider?: Order["payment"]["provider"];
  }): Promise<CreateOrderOutcome> {
    const buyer = normalizeBuyer(input.buyer);
    for (let attempt = 0; attempt < MAX_CODE_RETRIES; attempt++) {
      const { data, error } = await this.db.rpc("create_order", {
        p_buyer: buyer,
        p_quantity: input.quantity,
        // Só os lotes abertos AGORA (janela de datas), com quantidade resolvida;
        // a capacidade é global. Espelho exato de priceOrder() em pricing.ts.
        p_lots: activeLots(EVENT.lots, { capacity: TOTAL_CAPACITY }).map((l) => ({
          id: l.id,
          name: l.name,
          priceCents: l.priceCents,
          quantity: l.quantity,
        })),
        p_capacity: TOTAL_CAPACITY,
        p_reservation_minutes: EVENT.reservationMinutes,
        p_order_code: orderCode(),
        p_provider: input.provider ?? "mock",
      });
      if (isUniqueViolation(error)) continue; // código do pedido colidiu → tenta outro
      if (error) fail("create_order", error);
      const res = data as {
        order?: OrderRow;
        error?: "sold_out" | "insufficient" | "pending_exists";
        remaining?: number;
        order_id?: string | null;
      };
      if (res.error === "pending_exists") return { error: "pending_exists", orderId: res.order_id ?? null };
      if (res.error) return { error: res.error, remaining: Number(res.remaining ?? 0) };
      return { order: toOrder(res.order!) };
    }
    throw new Error("[SupabaseStore] create_order: não foi possível gerar código único");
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
    if (!UUID_RE.test(orderId)) return null;
    if (payment.expiresAt) {
      // A reserva nunca acaba antes do PIX: estende (só aumenta, só pendentes).
      const { error: extErr } = await this.db
        .from("orders")
        .update({ expires_at: new Date(payment.expiresAt).toISOString() })
        .eq("id", orderId)
        .eq("status", "pending")
        .lt("expires_at", new Date(payment.expiresAt).toISOString());
      if (extErr) fail("attachPayment(expires_at)", extErr);
    }
    const { data, error } = await this.db
      .from("orders")
      .update({
        payment_provider: payment.provider,
        payment_id: payment.paymentId,
        pix_code: payment.pixCode,
        pix_qr_base64: payment.pixQrBase64,
        ...(payment.checkoutUrl ? { checkout_url: payment.checkoutUrl } : {}),
      })
      .eq("id", orderId)
      .select("*")
      .maybeSingle();
    if (error) fail("attachPayment", error);
    return data ? toOrder(data as OrderRow) : null;
  }

  async markEmailSent(orderId: string): Promise<void> {
    if (!UUID_RE.test(orderId)) return;
    const { error } = await this.db.from("orders").update({ email_sent_at: new Date().toISOString() }).eq("id", orderId);
    if (error) fail("markEmailSent", error);
  }

  async getOrder(orderId: string): Promise<Order | null> {
    if (!UUID_RE.test(orderId)) return null; // evita erro de cast uuid no Postgres
    const { data, error } = await this.db.from("orders").select("*").eq("id", orderId).maybeSingle();
    if (error) fail("getOrder", error);
    return data ? toOrder(data as OrderRow) : null;
  }

  async getOrderByPaymentId(paymentId: string): Promise<Order | null> {
    const { data, error } = await this.db
      .from("orders")
      .select("*")
      .eq("payment_id", paymentId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) fail("getOrderByPaymentId", error);
    return data ? toOrder(data as OrderRow) : null;
  }

  async markOrderPaid(orderId: string, paymentId: string): ReturnType<Store["markOrderPaid"]> {
    if (!UUID_RE.test(orderId)) return null;
    for (let attempt = 0; attempt < MAX_CODE_RETRIES; attempt++) {
      // Códigos sobrando não fazem mal: o SQL usa só os `quantity` primeiros.
      const codes = Array.from({ length: 20 }, () => ticketCode());
      const { data, error } = await this.db.rpc("mark_order_paid", {
        p_order_id: orderId,
        p_payment_id: paymentId,
        p_ticket_codes: codes,
        p_capacity: TOTAL_CAPACITY,
      });
      if (isUniqueViolation(error)) continue; // colisão de código de ingresso → transação desfeita, tenta de novo
      if (error) fail("mark_order_paid", error);
      if (!data) return null;
      const res = data as { order: OrderRow; tickets: TicketRow[]; newly_paid: boolean };
      return { order: toOrder(res.order), tickets: res.tickets.map(toTicket), newlyPaid: res.newly_paid };
    }
    throw new Error("[SupabaseStore] mark_order_paid: não foi possível gerar códigos únicos");
  }

  async cancelOrder(orderId: string): Promise<Order | null> {
    if (!UUID_RE.test(orderId)) return null;
    const { data, error } = await this.db.rpc("cancel_order", { p_order_id: orderId });
    if (error) fail("cancel_order", error);
    return data ? toOrder(data as OrderRow) : null;
  }

  async getTicketsByOrder(orderId: string): Promise<Ticket[]> {
    if (!UUID_RE.test(orderId)) return [];
    const { data, error } = await this.db
      .from("tickets")
      .select("*")
      .eq("order_id", orderId)
      .order("position", { ascending: true });
    if (error) fail("getTicketsByOrder", error);
    return (data as TicketRow[]).map(toTicket);
  }

  async getTicket(ticketId: string): Promise<{ ticket: Ticket; order: Order } | null> {
    if (!UUID_RE.test(ticketId)) return null;
    const { data, error } = await this.db
      .from("tickets")
      .select("*, order:orders(*)")
      .eq("id", ticketId)
      .maybeSingle();
    if (error) fail("getTicket", error);
    if (!data) return null;
    const row = data as TicketRow & { order: OrderRow | null };
    if (!row.order) return null;
    return { ticket: toTicket(row), order: toOrder(row.order) };
  }

  async findPaidOrders(email: string, cpf: string): Promise<Order[]> {
    const e = email.trim().toLowerCase();
    const c = onlyDigits(cpf);
    if (!e || !c) return [];
    // E-mail já é gravado em minúsculas (normalizeBuyer + lower() no SQL) → eq simples.
    const { data, error } = await this.db
      .from("orders")
      .select("*")
      .eq("status", "paid")
      .eq("buyer_email", e)
      .eq("buyer_cpf", c)
      .order("created_at", { ascending: false });
    if (error) fail("findPaidOrders", error);
    return (data as OrderRow[]).map(toOrder);
  }

  async checkIn(ticketId: string, operator: string): Promise<CheckInResult> {
    if (!UUID_RE.test(ticketId)) return { status: "not_found" };
    const { data, error } = await this.db.rpc("check_in_ticket", {
      p_ticket_id: ticketId,
      p_operator: operator.slice(0, 80),
    });
    if (error) fail("check_in_ticket", error);
    const res = data as { status: CheckInResult["status"]; ticket?: TicketRow; order?: OrderRow };
    const orderInfo = () => {
      const o = toOrder(res.order!);
      return { id: o.id, code: o.code, buyer: o.buyer };
    };
    switch (res.status) {
      case "ok":
      case "already_used":
        return { status: res.status, ticket: toTicket(res.ticket!), order: orderInfo() };
      case "cancelled":
      case "not_paid":
        return { status: res.status, ticket: toTicket(res.ticket!) };
      default:
        return { status: "not_found" };
    }
  }

  async findTicketByCode(code: string): Promise<Ticket | null> {
    const norm = normalizeTicketCode(code);
    if (!norm) return null;
    const { data, error } = await this.db.from("tickets").select("*").eq("code", norm).maybeSingle();
    if (error) fail("findTicketByCode", error);
    return data ? toTicket(data as TicketRow) : null;
  }

  async getStats(): Promise<AdminStats> {
    const { data, error } = await this.db.rpc("get_admin_stats");
    if (error) fail("get_admin_stats", error);
    const s = data as {
      sold: number;
      reserved: number;
      revenue_cents: number;
      paid_orders: number;
      pending_orders: number;
      checked_in: number;
      used_by_lot: Record<string, number> | null;
      by_lot: { lot_id: string; lot_name: string; sold: number; revenue_cents: number }[];
      offline?: {
        revenda_tickets: number;
        revenda_cents: number;
        cortesia_tickets: number;
        received_cents: number;
        checked_in: number;
      } | null;
    };
    // Sempre lista todos os lotes configurados (mesmo com 0 vendidos), na ordem do evento.
    const byLot = EVENT.lots.map((l) => ({ lotId: l.id, lotName: l.name, sold: 0, revenueCents: 0 }));
    for (const r of s.by_lot ?? []) {
      let row = byLot.find((b) => b.lotId === r.lot_id);
      if (!row) byLot.push((row = { lotId: r.lot_id, lotName: r.lot_name, sold: 0, revenueCents: 0 }));
      row.sold = Number(r.sold);
      row.revenueCents = Number(r.revenue_cents);
    }
    return {
      availability: computeAvailability(Number(s.sold), Number(s.reserved), EVENT.lots, toUsage(s.used_by_lot), { capacity: TOTAL_CAPACITY }),
      revenueCents: Number(s.revenue_cents),
      paidOrders: Number(s.paid_orders),
      pendingOrders: Number(s.pending_orders),
      checkedIn: Number(s.checked_in),
      byLot,
      offline: {
        revendaTickets: Number(s.offline?.revenda_tickets ?? 0),
        revendaCents: Number(s.offline?.revenda_cents ?? 0),
        cortesiaTickets: Number(s.offline?.cortesia_tickets ?? 0),
        receivedCents: Number(s.offline?.received_cents ?? 0),
        checkedIn: Number(s.offline?.checked_in ?? 0),
      },
    };
  }

  async listOrders(opts: { status?: OrderStatus; search?: string; limit?: number; offset?: number }) {
    const limit = Math.min(opts.limit ?? 50, 1000);
    const offset = opts.offset ?? 0;
    let q = this.db.from("orders").select("*", { count: "exact" });

    // "expired" e "pending" consideram o horário (pendente vencido = expirado).
    const nowIso = new Date().toISOString();
    if (opts.status === "pending") q = q.eq("status", "pending").gt("expires_at", nowIso);
    else if (opts.status === "expired") q = q.or(`status.eq.expired,and(status.eq.pending,expires_at.lte."${nowIso}")`);
    else if (opts.status) q = q.eq("status", opts.status);

    const term = sanitizeSearch(opts.search ?? "");
    if (term) {
      const filters = [`buyer_name.ilike."*${term}*"`, `buyer_email.ilike."*${term}*"`, `code.ilike."*${term}*"`];
      const digits = onlyDigits(term);
      if (digits.length >= 3 && /^[\d.\-\s]+$/.test(term)) filters.push(`buyer_cpf.like."*${digits}*"`);
      q = q.or(filters.join(","));
    }

    const { data, error, count } = await q
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);
    if (error) fail("listOrders", error);
    return { orders: (data as OrderRow[]).map(toOrder), total: count ?? 0 };
  }

  async listTickets(opts: { search?: string; limit?: number; offset?: number }) {
    const limit = Math.min(opts.limit ?? 50, 1000);
    const offset = opts.offset ?? 0;
    let q = this.db.from("tickets").select("*", { count: "exact" });
    const term = sanitizeSearch(opts.search ?? "");
    if (term) q = q.or(`code.ilike."*${term}*",holder_name.ilike."*${term}*"`);
    const { data, error, count } = await q
      .order("created_at", { ascending: false })
      .order("code", { ascending: true })
      .range(offset, offset + limit - 1);
    if (error) fail("listTickets", error);
    return { tickets: (data as TicketRow[]).map(toTicket), total: count ?? 0 };
  }

  // ---------------------------------------------------------------- parceiros

  async createPartner(input: { kind: PartnerKind; name: string; phone: string; quota: number; accessToken: string }) {
    const { data, error } = await this.db
      .from("partners")
      .insert({
        kind: input.kind,
        name: input.name.trim().replace(/\s+/g, " "),
        phone: onlyDigits(input.phone),
        quota: input.quota,
        access_token: input.accessToken,
      })
      .select("*")
      .single();
    if (error) fail("createPartner", error);
    return toPartner(data as PartnerRow);
  }

  async updatePartner(id: string, patch: Partial<Pick<Partner, "name" | "phone" | "quota" | "active" | "accessToken">>) {
    if (!UUID_RE.test(id)) return null;
    const row: Partial<PartnerRow> = {};
    if (patch.name !== undefined) row.name = patch.name.trim().replace(/\s+/g, " ");
    if (patch.phone !== undefined) row.phone = onlyDigits(patch.phone);
    if (patch.quota !== undefined) row.quota = patch.quota;
    if (patch.active !== undefined) row.active = patch.active;
    if (patch.accessToken !== undefined) row.access_token = patch.accessToken;
    const { data, error } = await this.db.from("partners").update(row).eq("id", id).select("*").maybeSingle();
    if (error) fail("updatePartner", error);
    return data ? toPartner(data as PartnerRow) : null;
  }

  async getPartnerByToken(token: string) {
    const { data, error } = await this.db.from("partners").select("*").eq("access_token", token).maybeSingle();
    if (error) fail("getPartnerByToken", error);
    return data ? toPartner(data as PartnerRow) : null;
  }

  async getPartnerSummary(id: string) {
    if (!UUID_RE.test(id)) return null;
    const { data, error } = await this.db.rpc("get_partner_summaries", { p_partner_id: id });
    if (error) fail("get_partner_summaries", error);
    const rows = (data ?? []) as SummaryRow[];
    return rows[0] ? toSummary(rows[0]) : null;
  }

  async listPartnerSummaries() {
    const { data, error } = await this.db.rpc("get_partner_summaries", { p_partner_id: null });
    if (error) fail("get_partner_summaries", error);
    return ((data ?? []) as SummaryRow[]).map(toSummary);
  }

  async listPartnerSales(partnerId: string, opts: { limit?: number } = {}) {
    if (!UUID_RE.test(partnerId)) return [];
    const { data, error } = await this.db
      .from("orders")
      .select("*, tickets(*)")
      .eq("partner_id", partnerId)
      .order("created_at", { ascending: false })
      .limit(Math.min(opts.limit ?? 200, 1000));
    if (error) fail("listPartnerSales", error);
    return (data as (OrderRow & { tickets: TicketRow[] })[]).map((r) => ({
      order: toOrder(r),
      tickets: [...(r.tickets ?? [])].sort((a, b) => a.position - b.position).map(toTicket),
    }));
  }

  async createOfflineSale(input: {
    partnerId: string;
    buyerName: string;
    buyerPhone: string;
    quantity: number;
    unitPriceCents: number;
    lotName: string;
  }): Promise<OfflineSaleOutcome> {
    if (!UUID_RE.test(input.partnerId)) return { error: "partner_not_found" };
    for (let attempt = 0; attempt < MAX_CODE_RETRIES; attempt++) {
      const { data, error } = await this.db.rpc("create_offline_sale", {
        p_partner_id: input.partnerId,
        p_buyer_name: input.buyerName.trim().replace(/\s+/g, " "),
        p_buyer_phone: onlyDigits(input.buyerPhone),
        p_quantity: input.quantity,
        p_unit_price_cents: input.unitPriceCents,
        p_lot_name: input.lotName,
        p_order_code: orderCode(),
        p_ticket_codes: Array.from({ length: input.quantity }, () => ticketCode()),
      });
      if (isUniqueViolation(error)) continue; // código colidiu → transação desfeita, tenta de novo
      if (error) fail("create_offline_sale", error);
      const res = data as {
        order?: OrderRow;
        tickets?: TicketRow[];
        error?: "partner_not_found" | "inactive" | "quota_exceeded";
        remaining?: number;
      };
      if (res.error === "quota_exceeded") return { error: "quota_exceeded", remaining: Number(res.remaining ?? 0) };
      if (res.error) return { error: res.error };
      return { order: toOrder(res.order!), tickets: (res.tickets ?? []).map(toTicket) };
    }
    throw new Error("[SupabaseStore] create_offline_sale: não foi possível gerar códigos únicos");
  }

  async addPartnerPayment(input: { partnerId: string; amountCents: number; note: string; createdBy: string }) {
    if (!UUID_RE.test(input.partnerId)) return null;
    const { data, error } = await this.db
      .from("partner_payments")
      .insert({
        partner_id: input.partnerId,
        amount_cents: input.amountCents,
        note: input.note.trim().slice(0, 200),
        created_by: input.createdBy.slice(0, 80),
      })
      .select("*")
      .single();
    if (error) {
      if (error.code === "23503") return null; // parceiro não existe
      fail("addPartnerPayment", error);
    }
    return toPayment(data as PaymentRow);
  }

  async listPartnerPayments(partnerId: string) {
    if (!UUID_RE.test(partnerId)) return [];
    const { data, error } = await this.db
      .from("partner_payments")
      .select("*")
      .eq("partner_id", partnerId)
      .order("created_at", { ascending: false });
    if (error) fail("listPartnerPayments", error);
    return (data as PaymentRow[]).map(toPayment);
  }

}
