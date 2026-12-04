import "server-only";
import QRCode, { type QRCodeToBufferOptions } from "qrcode";
import { buildTicketQrPayload } from "@/lib/tickets/qr";

/** Mesmas opções para a página do ingresso e para o e-mail. */
const QR_OPTIONS = {
  errorCorrectionLevel: "M",
  margin: 1,
  width: 512,
  color: { dark: "#13042a", light: "#ffffff" },
} as const;

/** PNG (data URL) do QR assinado do ingresso. */
export async function ticketQrDataUrl(ticketId: string): Promise<string> {
  return QRCode.toDataURL(buildTicketQrPayload(ticketId), { ...QR_OPTIONS, type: "image/png" });
}

/** PNG binário do QR (usado como anexo inline no e-mail). */
export async function ticketQrPngBuffer(ticketId: string): Promise<Buffer> {
  const opts: QRCodeToBufferOptions = { ...QR_OPTIONS, type: "png" };
  return QRCode.toBuffer(buildTicketQrPayload(ticketId), opts);
}
