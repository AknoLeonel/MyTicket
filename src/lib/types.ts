/** Tipos de domínio compartilhados por todo o app (servidor e cliente). */

export type OrderStatus = "pending" | "paid" | "expired" | "cancelled";
export type TicketStatus = "valid" | "used" | "cancelled";

export type Buyer = {
  name: string;
  email: string;
  /** Somente dígitos, com DDD. Ex: "77999998888" */
  phone: string;
  /** Somente dígitos (11). */
  cpf: string;
};

/** Quantos ingressos de cada lote compõem um pedido (pedido pode cruzar a virada de lote). */
export type LotLine = {
  lotId: string;
  lotName: string;
  unitPriceCents: number;
  quantity: number;
};

export type Order = {
  id: string; // uuid
  /** Código curto legível (ex: "FF-7K2Q9") para suporte. */
  code: string;
  buyer: Buyer;
  quantity: number;
  lines: LotLine[];
  totalCents: number;
  status: OrderStatus;
  payment: {
    provider: "mercadopago" | "mock";
    paymentId: string | null;
    /** PIX copia-e-cola */
    pixCode: string | null;
    /** PNG base64 (sem prefixo data:) do QR do PIX */
    pixQrBase64: string | null;
  };
  /** Até quando a reserva vale (ISO). */
  expiresAt: string;
  createdAt: string;
  paidAt: string | null;
  /** Quando o e-mail com os ingressos foi enviado (null = ainda devido). */
  emailSentAt: string | null;
};

export type Ticket = {
  id: string; // uuid
  orderId: string;
  /** Código curto legível impresso no ingresso (ex: "A3F9-2KQ7"). */
  code: string;
  holderName: string;
  lotId: string;
  lotName: string;
  priceCents: number;
  status: TicketStatus;
  checkedInAt: string | null;
  checkedInBy: string | null;
  createdAt: string;
};

export type Availability = {
  capacity: number;
  /** Ingressos pagos. */
  sold: number;
  /** Ingressos segurados por pedidos pendentes ainda dentro do prazo. */
  reserved: number;
  /** capacity - sold - reserved */
  remaining: number;
  /** Lote vigente para o PRÓXIMO ingresso (null = esgotado). */
  currentLot: { id: string; name: string; priceCents: number; remainingInLot: number } | null;
  nextLot: { id: string; name: string; priceCents: number } | null;
  soldOut: boolean;
  /** lotId → ingressos consumidos (emitidos + reservados no prazo). Base do preço por lote. */
  usedByLot: Record<string, number>;
};

export type CheckInResult =
  | { status: "ok"; ticket: Ticket; order: Pick<Order, "id" | "code" | "buyer"> }
  | { status: "already_used"; ticket: Ticket; order: Pick<Order, "id" | "code" | "buyer"> }
  | { status: "cancelled"; ticket: Ticket }
  | { status: "not_paid"; ticket: Ticket }
  | { status: "not_found" }
  | { status: "invalid_signature" };

export type AdminStats = {
  availability: Availability;
  revenueCents: number;
  paidOrders: number;
  pendingOrders: number;
  checkedIn: number;
  byLot: { lotId: string; lotName: string; sold: number; revenueCents: number }[];
};
