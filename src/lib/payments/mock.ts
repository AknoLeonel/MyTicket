import "server-only";
import { createHash } from "node:crypto";
import QRCode from "qrcode";
import { getStore } from "@/lib/db";
import type { Order } from "@/lib/types";
import type { PaymentInfo, PaymentProvider, PaymentStatus } from "./index";

/**
 * PIX simulado (modo demo). Gera um "copia-e-cola" no formato EMV/BR Code
 * real (com CRC16 válido) mas com chave fictícia — nenhum banco vai aceitar
 * pagar. O status é lido do próprio store (o botão "simular pagamento"
 * marca o pedido como pago).
 */

function emv(id: string, value: string): string {
  return `${id}${value.length.toString().padStart(2, "0")}${value}`;
}

/** CRC16-CCITT (0x1021, init 0xFFFF) — o mesmo usado pelo BR Code. */
function crc16(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
      crc &= 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** Determinístico por pedido: mesmo pedido → mesmo código. */
export function buildMockPixCode(order: Pick<Order, "id" | "code" | "totalCents">): string {
  // Chave aleatória (EVP) fictícia derivada do id do pedido.
  const h = createHash("sha256").update(`mock-pix:${order.id}`).digest("hex");
  const evp = `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
  const txid = order.code.replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "DEMO";
  const payload =
    emv("00", "01") +
    emv("26", emv("00", "br.gov.bcb.pix") + emv("01", evp)) +
    emv("52", "0000") +
    emv("53", "986") +
    emv("54", (order.totalCents / 100).toFixed(2)) +
    emv("58", "BR") +
    emv("59", "MYTICKET DEMO") +
    emv("60", "FORMOSA R PRETO") +
    emv("62", emv("05", txid)) +
    "6304";
  return payload + crc16(payload);
}

export function mockPaymentId(orderId: string): string {
  return `mock-${orderId}`;
}

async function readMock(paymentId: string): Promise<PaymentInfo | null> {
  const order = await getStore().getOrderByPaymentId(paymentId);
  if (!order) return null;
  const status: PaymentStatus =
    order.status === "paid" ? "approved" : order.status === "cancelled" ? "cancelled" : "pending";
  return { paymentId, status, externalReference: order.id, amountCents: order.totalCents };
}

export const mockProvider: PaymentProvider = {
  name: "mock",

  async createPix(order: Order) {
    const pixCode = buildMockPixCode(order);
    const dataUrl = await QRCode.toDataURL(pixCode, {
      errorCorrectionLevel: "M",
      margin: 1,
      width: 512,
      color: { dark: "#13042a", light: "#ffffff" },
    });
    return {
      provider: "mock",
      paymentId: mockPaymentId(order.id),
      pixCode,
      pixQrBase64: dataUrl.replace(/^data:image\/png;base64,/, ""),
      expiresAt: order.expiresAt,
    };
  },

  getPayment: readMock,

  async getStatus(paymentId: string) {
    return (await readMock(paymentId))?.status ?? "unknown";
  },
};
