import "server-only";
import type { Order } from "@/lib/types";
import { hasInfinitePay, hasMercadoPago } from "@/lib/env";
import { infinitePayProvider } from "./infinitepay";
import { mercadoPagoProvider } from "./mercadopago";
import { mockProvider } from "./mock";

/**
 * Camada de pagamento. Três implementações com a mesma interface:
 *  - InfinitePay (produção, quando INFINITEPAY_HANDLE existe): o comprador paga
 *    PIX ou cartão na página da InfinitePay (checkoutUrl) e volta para o site.
 *  - Mercado Pago (quando MERCADOPAGO_ACCESS_TOKEN existe): QR PIX no próprio site.
 *  - Mock (modo demo: PIX falso + botão "simular pagamento")
 */

export type ProviderName = Order["payment"]["provider"];

export type PaymentStatus = "approved" | "pending" | "rejected" | "cancelled" | "refunded" | "unknown";

export type PixCharge = {
  provider: ProviderName;
  /** null = o id só existe depois do pagamento (InfinitePay: transaction_nsu). */
  paymentId: string | null;
  /** PIX copia-e-cola (null quando o pagamento é na página do provedor). */
  pixCode: string | null;
  /** PNG base64 SEM prefixo "data:". */
  pixQrBase64: string | null;
  /** Página de pagamento do provedor (InfinitePay). */
  checkoutUrl?: string | null;
  /** Validade do PIX no provedor (ISO). */
  expiresAt: string;
};

/** Visão normalizada de um pagamento consultado no provedor (nunca confie no corpo do webhook). */
export type PaymentInfo = {
  paymentId: string;
  status: PaymentStatus;
  /** = order.id (external_reference). */
  externalReference: string | null;
  /** Valor cobrado em centavos (para conferir com o pedido). */
  amountCents: number | null;
};

export interface PaymentProvider {
  readonly name: ProviderName;
  createPix(order: Order): Promise<PixCharge>;
  getStatus(paymentId: string): Promise<PaymentStatus>;
  /** Detalhes do pagamento (status + referência + valor). null se não existir. */
  getPayment(paymentId: string): Promise<PaymentInfo | null>;
}

/** Provedor ativo para NOVOS pedidos. */
export function getPaymentProvider(): PaymentProvider {
  if (hasInfinitePay()) return infinitePayProvider;
  return hasMercadoPago() ? mercadoPagoProvider : mockProvider;
}

/** Provedor que criou um pedido existente (null se ele não estiver mais configurado). */
export function getProviderFor(name: ProviderName): PaymentProvider | null {
  if (name === "mercadopago") return hasMercadoPago() ? mercadoPagoProvider : null;
  // InfinitePay não tem consulta só pelo id: a conferência usa order_nsu + slug +
  // transaction_nsu (webhook ou volta do checkout) — ver confirmInfinitePayPayment.
  if (name === "infinitepay") return null;
  if (name === "manual") return null;
  return mockProvider;
}

export class PaymentProviderError extends Error {
  constructor(
    message: string,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = "PaymentProviderError";
  }
}
