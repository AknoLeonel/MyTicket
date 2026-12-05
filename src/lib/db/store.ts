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

/**
 * Contrato de persistência. Duas implementações:
 *  - MemoryStore   (src/lib/db/memory.ts)   → modo demo / dev, sem dependências
 *  - SupabaseStore (src/lib/db/supabase.ts) → produção (Postgres + funções RPC atômicas)
 *
 * Use sempre `getStore()` de "@/lib/db" — nunca instancie direto.
 *
 * Regras que TODA implementação deve garantir:
 *  1. createOrder é atômico: duas compras simultâneas nunca vendem acima da
 *     capacidade nem pegam o mesmo "slot" de lote. Preço calculado com
 *     priceOrder(usedByLot, qty) — consumo real de cada lote (emitidos +
 *     pendentes não expirados). Um CPF/e-mail só pode ter UM pedido pendente
 *     no prazo por vez (anti-"segura estoque").
 *  2. markOrderPaid é idempotente: chamar 2x não duplica ingressos.
 *     Pedido "expired" com pagamento confirmado só é emitido se ainda couber
 *     na capacidade; senão é CANCELADO (sem ingressos) e precisa de estorno
 *     manual — nunca vende acima da capacidade.
 *  3. checkIn é atômico: dois leitores lendo o mesmo QR ao mesmo tempo →
 *     só um recebe "ok", o outro "already_used".
 *  4. Pedidos pendentes com expiresAt < agora deixam de contar como reservados.
 */
export type CreateOrderOutcome =
  | { order: Order }
  | { error: "sold_out" | "insufficient"; remaining: number }
  /** Já existe pedido pendente no prazo para este CPF ou e-mail. `orderId` só vem se CPF E e-mail batem. */
  | { error: "pending_exists"; orderId: string | null };

/** Venda fora do site (revendedor em dinheiro / cortesia de patrocinador). */
export type OfflineSaleOutcome =
  | { order: Order; tickets: Ticket[] }
  | { error: "partner_not_found" | "inactive" | "sales_closed" }
  | { error: "quota_exceeded"; remaining: number };

/**
 * Regras da venda fora do site:
 *  5. createOfflineSale é atômico POR PARCEIRO: duas vendas simultâneas do
 *     mesmo revendedor nunca passam da cota. O pedido já nasce "paid" com
 *     channel "revenda"/"cortesia" e os ingressos emitidos.
 *  6. Pedidos fora do site NÃO contam em sold/reserved/usedByLot/capacidade
 *     nem na receita online (getAvailability/getStats/createOrder ignoram).
 */
export interface Store {
  readonly kind: "memory" | "supabase";

  getAvailability(): Promise<Availability>;

  /**
   * Reserva atômica. `provider` = quem vai cobrar o PIX (gravado já na criação,
   * para um pedido que falhe no meio do caminho não ficar marcado como "mock").
   */
  createOrder(input: {
    buyer: Buyer;
    quantity: number;
    provider?: Order["payment"]["provider"];
  }): Promise<CreateOrderOutcome>;

  /**
   * Grava os dados do PIX. Se `expiresAt` (validade do PIX no provedor) vier,
   * a reserva é estendida para no mínimo esse horário — a reserva NUNCA acaba
   * antes do PIX deixar de ser pagável.
   */
  attachPayment(
    orderId: string,
    payment: {
      provider: Order["payment"]["provider"];
      /** null = o provedor só informa o id quando o pagamento acontece (InfinitePay). */
      paymentId: string | null;
      pixCode: string | null;
      pixQrBase64: string | null;
      checkoutUrl?: string | null;
      expiresAt?: string;
    },
  ): Promise<Order | null>;

  /** Registra que o e-mail com os ingressos foi enviado. */
  markEmailSent(orderId: string): Promise<void>;

  getOrder(orderId: string): Promise<Order | null>;
  getOrderByPaymentId(paymentId: string): Promise<Order | null>;

  /**
   * Idempotente. Retorna o pedido pago e seus ingressos.
   * `newlyPaid` = true SOMENTE na chamada que efetivamente mudou o status para
   * "paid" (use para disparar o e-mail uma única vez).
   */
  markOrderPaid(
    orderId: string,
    paymentId: string,
  ): Promise<{ order: Order; tickets: Ticket[]; newlyPaid: boolean } | null>;

  /** Marca pedido como cancelled (pagamento recusado/estornado) e cancela ingressos. */
  cancelOrder(orderId: string): Promise<Order | null>;

  getTicketsByOrder(orderId: string): Promise<Ticket[]>;
  getTicket(ticketId: string): Promise<{ ticket: Ticket; order: Order } | null>;

  /** Busca pedidos pagos por e-mail + CPF (ambos precisam bater). */
  findPaidOrders(email: string, cpf: string): Promise<Order[]>;

  /** Check-in atômico pela portaria. `operator` = identificação do leitor. */
  checkIn(ticketId: string, operator: string): Promise<CheckInResult>;

  /** Check-in manual por código curto do ingresso (ex: "A3F9-2KQ7"). */
  findTicketByCode(code: string): Promise<Ticket | null>;

  // ---- Admin ----
  getStats(): Promise<AdminStats>;
  listOrders(opts: { status?: OrderStatus; search?: string; limit?: number; offset?: number }): Promise<{
    orders: Order[];
    total: number;
  }>;
  listTickets(opts: { search?: string; limit?: number; offset?: number }): Promise<{ tickets: Ticket[]; total: number }>;

  // ---- Parceiros (revendedores / patrocinadores) ----
  createPartner(input: { kind: PartnerKind; name: string; phone: string; quota: number; accessToken: string }): Promise<Partner>;
  updatePartner(
    id: string,
    patch: Partial<Pick<Partner, "name" | "phone" | "quota" | "active" | "accessToken">>,
  ): Promise<Partner | null>;
  getPartnerByToken(token: string): Promise<Partner | null>;
  getPartnerSummary(id: string): Promise<PartnerSummary | null>;
  listPartnerSummaries(): Promise<PartnerSummary[]>;
  /** Vendas do parceiro (mais recentes primeiro), com os ingressos. */
  listPartnerSales(partnerId: string, opts?: { limit?: number }): Promise<{ order: Order; tickets: Ticket[] }[]>;
  createOfflineSale(input: {
    partnerId: string;
    buyerName: string;
    buyerPhone: string;
    quantity: number;
    /** Preço unitário e nome do lote calculados no TS (src/lib/partners.ts). */
    unitPriceCents: number;
    lotName: string;
  }): Promise<OfflineSaleOutcome>;
  addPartnerPayment(input: { partnerId: string; amountCents: number; note: string; createdBy: string }): Promise<PartnerPayment | null>;
  listPartnerPayments(partnerId: string): Promise<PartnerPayment[]>;
}
