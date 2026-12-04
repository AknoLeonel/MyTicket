import "server-only";
import type { Order } from "@/lib/types";
import { hasMercadoPago } from "@/lib/env";
import { mercadoPagoProvider } from "./mercadopago";
import { mockProvider } from "./mock";

/**
 * Camada de pagamento PIX. Duas implementações com a mesma interface:
 *  - Mercado Pago (produção, quando MERCADOPAGO_ACCESS_TOKEN existe)
 *  - Mock (modo demo: PIX falso + botão "simular pagamento")
 */

export type ProviderName = Order["payment"]["provider"];

export type PaymentStatus = "approved" | "pending" | "rejected" | "cancelled" | "refunded" | "unknown";

export type PixCharge = {
  provider: ProviderName;
  paymentId: string;
  /** PIX copia-e-cola. */
  pixCode: string;
  /** PNG base64 SEM prefixo "data:". */
  pixQrBase64: string;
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
  return hasMercadoPago() ? mercadoPagoProvider : mockProvider;
}

/** Provedor que criou um pedido existente (null se ele não estiver mais configurado). */
export function getProviderFor(name: ProviderName): PaymentProvider | null {
  if (name === "mercadopago") return hasMercadoPago() ? mercadoPagoProvider : null;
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
