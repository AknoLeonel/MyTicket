import { ImageResponse } from "next/og";
import { TicketGlyphIcon } from "@/components/landing/ticket-glyph";

/**
 * Favicons gerados: /icon/32 (aba do navegador), /icon/192 e /icon/512 (manifest/PWA).
 * Substitui o antigo favicon.ico.
 */
const SIZES = [32, 192, 512] as const;

export function generateImageMetadata() {
  return SIZES.map((s) => ({
    id: String(s),
    size: { width: s, height: s },
    contentType: "image/png",
    alt: "Ícone MyTicket",
  }));
}

export default async function Icon({ id }: { id: Promise<string | number> }) {
  const requested = Number(await id);
  const s = SIZES.find((x) => x === requested) ?? 32;
  // 512 é usado como "maskable": sem cantos arredondados, o sistema recorta.
  return new ImageResponse(<TicketGlyphIcon size={s} rounded={s < 512} />, { width: s, height: s });
}
