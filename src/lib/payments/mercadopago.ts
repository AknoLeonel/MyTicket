import "server-only";
import { MercadoPagoConfig, Payment } from "mercadopago";
import { EVENT, SITE_URL } from "@/config/event";
import { env, isProduction } from "@/lib/env";
import type { Order } from "@/lib/types";
import {
  PaymentProviderError,
  type PaymentInfo,
  type PaymentProvider,
  type PaymentStatus,
} from "./index";

/**
 * Mercado Pago — PIX via API de Pagamentos (SDK v3).
 * Docs: POST /v1/payments com payment_method_id "pix"; o QR vem em
 * point_of_interaction.transaction_data.{qr_code, qr_code_base64}.
 */

let client: Payment | null = null;
function payments(): Payment {
  if (client) return client;
  const accessToken = env.mercadoPagoAccessToken();
  if (!accessToken) throw new PaymentProviderError("MERCADOPAGO_ACCESS_TOKEN não configurado");
  client = new Payment(new MercadoPagoConfig({ accessToken, options: { timeout: 10_000 } }));
  return client;
}

/** O MP exige PIX com validade mínima de ~30 min; garantimos uma folga. */
const MIN_PIX_MINUTES = 31;

/** "2027-01-23T22:00:00.000-03:00" — formato aceito por date_of_expiration. */
export function toMpDate(date: Date): string {
  const shifted = new Date(date.getTime() - 3 * 60 * 60 * 1000);
  return shifted.toISOString().replace("Z", "-03:00");
}

function splitName(full: string): { first: string; last: string } {
  const parts = full.trim().split(/\s+/);
  const first = parts.shift() ?? full;
  return { first, last: parts.join(" ") || first };
}

export function mapMpStatus(status: string | undefined): PaymentStatus {
  switch (status) {
    case "approved":
      return "approved";
    case "pending":
    case "in_process":
    case "authorized":
      return "pending";
    case "rejected":
      return "rejected";
    case "cancelled":
      return "cancelled";
    case "refunded":
    case "charged_back":
      return "refunded";
    default:
      return "unknown";
  }
}

export const mercadoPagoProvider: PaymentProvider = {
  name: "mercadopago",

  async createPix(order: Order) {
    // A reserva no nosso banco vale reservationMinutes; o PIX no MP pode durar
    // um pouco mais (mínimo exigido). O service estende a reserva até o fim
    // do PIX (+ folga) via attachPayment — o PIX nunca é pagável com as vagas já liberadas.
    const minExpiry = Date.now() + MIN_PIX_MINUTES * 60_000;
    const expires = new Date(Math.max(new Date(order.expiresAt).getTime(), minExpiry));
    const { first, last } = splitName(order.buyer.name);
    const notificationUrl = SITE_URL.startsWith("https://")
      ? `${SITE_URL}/api/webhooks/mercadopago`
      : undefined;
    if (!notificationUrl && isProduction()) {
      // Sem https o MP não aceita webhook: só o polling da página detecta o pagamento.
      console.error("[mercadopago] NEXT_PUBLIC_SITE_URL não é https — webhook DESATIVADO. Configure a URL pública https do site.");
    }

    let res;
    try {
      res = await payments().create({
        body: {
          transaction_amount: order.totalCents / 100,
          description: `${EVENT.name} ${EVENT.edition} — ${order.quantity} ingresso(s) — pedido ${order.code}`,
          payment_method_id: "pix",
          external_reference: order.id,
          notification_url: notificationUrl,
          date_of_expiration: toMpDate(expires),
          payer: {
            email: order.buyer.email,
            first_name: first,
            last_name: last,
            identification: { type: "CPF", number: order.buyer.cpf },
          },
        },
        requestOptions: { idempotencyKey: order.id },
      });
    } catch (err) {
      throw new PaymentProviderError("Falha ao criar PIX no Mercado Pago", err);
    }

    const tx = res.point_of_interaction?.transaction_data;
    if (!res.id || !tx?.qr_code || !tx.qr_code_base64) {
      throw new PaymentProviderError("Resposta do Mercado Pago sem dados do PIX");
    }
    return {
      provider: "mercadopago",
      paymentId: String(res.id),
      pixCode: tx.qr_code,
      pixQrBase64: tx.qr_code_base64,
      expiresAt: res.date_of_expiration ? new Date(res.date_of_expiration).toISOString() : expires.toISOString(),
    };
  },

  async getPayment(paymentId: string): Promise<PaymentInfo | null> {
    try {
      const res = await payments().get({ id: paymentId });
      return {
        paymentId: String(res.id ?? paymentId),
        status: mapMpStatus(res.status),
        externalReference: res.external_reference ?? null,
        amountCents: typeof res.transaction_amount === "number" ? Math.round(res.transaction_amount * 100) : null,
      };
    } catch (err) {
      // 404 = pagamento não existe nesta conta → null; demais erros sobem.
      const status = (err as { status?: number; statusCode?: number } | null)?.status ??
        (err as { statusCode?: number } | null)?.statusCode;
      if (status === 404) return null;
      throw new PaymentProviderError("Falha ao consultar pagamento no Mercado Pago", err);
    }
  },

  async getStatus(paymentId: string) {
    const info = await this.getPayment(paymentId);
    return info?.status ?? "unknown";
  },
};
