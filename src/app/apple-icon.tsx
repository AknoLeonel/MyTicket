import { ImageResponse } from "next/og";
import { TicketGlyphIcon } from "@/components/landing/ticket-glyph";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** Ícone para "Adicionar à tela de início" do iOS (o iOS arredonda sozinho). */
export default function AppleIcon() {
  return new ImageResponse(<TicketGlyphIcon size={180} rounded={false} />, size);
}
