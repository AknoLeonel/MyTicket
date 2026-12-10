import type { CSSProperties } from "react";
import { ImageResponse } from "next/og";
import { EVENT } from "@/config/event";
import { formatDateShort } from "@/lib/format";
import { loadDisplayFont } from "@/components/landing/og-font";
import { guests, headliner, lineupText, surpriseText } from "@/components/landing/content";

export const alt = `${EVENT.name} ${EVENT.edition} com ${lineupText} — ingressos em ${EVENT.venue.city} (${EVENT.venue.state})`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const C = {
  night: "#13042a",
  grape: "#2a0b52",
  violet: "#8b3dff",
  pink: "#ff5fc8",
  cream: "#fff6fd",
  lilac: "#d6c2ff",
};

const BLOB =
  "M47.5,-58.9C60.1,-47.4,68.2,-30.9,71.4,-13.4C74.6,4.1,72.9,22.7,63.4,36.2C53.9,49.7,36.6,58.2,18.3,64.6C0,71,-19.3,75.4,-36.2,69.4C-53.1,63.4,-67.6,47,-73.2,28.3C-78.8,9.6,-75.5,-11.4,-66,-28.4C-56.5,-45.4,-40.8,-58.4,-24.6,-68.6C-8.4,-78.8,8.3,-86.2,23.4,-82.6C38.5,-79,52,-64.4,47.5,-58.9Z";
const SPARKLE = "M12 0c.9 6.6 4.5 10.6 12 12-7.5 1.4-11.1 5.4-12 12-.9-6.6-4.5-10.6-12-12C7.5 10.6 11.1 6.6 12 0Z";

function Sparkle({ size: s, color, style }: { size: number; color: string; style: CSSProperties }) {
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" style={{ position: "absolute", ...style }}>
      <path fill={color} d={SPARKLE} />
    </svg>
  );
}

/** Imagem de compartilhamento 1200×630 no estilo da arte (roxo, blob rosa, ondas). */
export default async function OpengraphImage() {
  const date = formatDateShort(EVENT.startsAt).replace(".", "").toUpperCase();
  const title = "FORRÓ ELETRO";
  const guestLine = [...guests.map((g) => g.name), ...(surpriseText ? [surpriseText] : [])]
    .join(" + ")
    .toUpperCase();
  // Cabe à esquerda do selo (~700px): fonte encolhe com o tamanho da linha (Unbounded 900 ≈ 0,74em por letra).
  const guestSize = Math.min(34, Math.floor(700 / (Math.max(guestLine.length, 1) * 0.74)));
  const texts = `${title}${EVENT.edition}${headliner.name}${guestLine}+${date}${EVENT.venue.city}${EVENT.venue.state}AO VIVOINGRESSOSONLINEQR NA HORA0123456789•ABCDEFGHIJKLMNOPQRSTUVWXYZÓÔÇÕ`;
  const font = await loadDisplayFont(texts, 900);
  const display = font ? "Unbounded" : undefined;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          position: "relative",
          overflow: "hidden",
          backgroundColor: C.night,
          backgroundImage: `radial-gradient(circle at 85% 0%, rgba(255,95,200,0.45), transparent 55%), radial-gradient(circle at 0% 35%, rgba(139,61,255,0.75), transparent 60%), linear-gradient(180deg, #3a0f78 0%, #22094a 60%, ${C.night} 100%)`,
          color: C.cream,
          fontFamily: display,
        }}
      >
        {/* blob rosa */}
        <svg width={620} height={620} viewBox="0 0 200 200" style={{ position: "absolute", right: -120, top: -70 }}>
          <path fill={C.pink} d={BLOB} transform="translate(100 100)" />
        </svg>
        {/* ondas brancas */}
        <svg width={1300} height={80} viewBox="0 0 1300 80" style={{ position: "absolute", left: -40, bottom: 34 }}>
          <path
            d="M0 40 Q40 4 80 40 T160 40 T240 40 T320 40 T400 40 T480 40 T560 40 T640 40 T720 40 T800 40 T880 40 T960 40 T1040 40 T1120 40 T1200 40 T1280 40"
            stroke={C.cream}
            strokeWidth={12}
            strokeLinecap="round"
            fill="none"
          />
        </svg>
        <Sparkle size={54} color={C.cream} style={{ left: 640, top: 440 }} />
        <Sparkle size={30} color={C.lilac} style={{ left: 40, top: 300 }} />
        <Sparkle size={40} color={C.cream} style={{ right: 90, bottom: 150 }} />

        <div style={{ display: "flex", flexDirection: "column", padding: "64px 72px", width: "100%" }}>
          <div style={{ display: "flex", gap: 14 }}>
            <div
              style={{
                display: "flex",
                padding: "10px 22px",
                borderRadius: 999,
                backgroundColor: C.pink,
                color: C.night,
                fontSize: 26,
                fontWeight: 900,
              }}
            >
              {date}
            </div>
            <div
              style={{
                display: "flex",
                padding: "10px 22px",
                borderRadius: 999,
                backgroundColor: "rgba(19,4,42,0.6)",
                border: "2px solid rgba(255,255,255,0.2)",
                fontSize: 26,
                fontWeight: 900,
              }}
            >
              {`${EVENT.venue.city.toUpperCase()} • ${EVENT.venue.state}`}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              marginTop: 34,
              fontSize: 132,
              fontWeight: 900,
              lineHeight: 0.88,
              letterSpacing: -6,
            }}
          >
            {/* Ano ao lado de "FORRÓ" (como no site): fica longe do selo da direita. */}
            <div style={{ display: "flex", alignItems: "flex-start", gap: 20 }}>
              <span>FORRÓ</span>
              <span style={{ fontSize: 56, color: C.cream, transform: "rotate(-6deg)", marginTop: 6 }}>
                {EVENT.edition}
              </span>
            </div>
            <span>ELETRO</span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 18, marginTop: 20, fontSize: 52, fontWeight: 900 }}>
            <span style={{ fontSize: 28, color: C.lilac, letterSpacing: 4 }}>COM</span>
            <span>{headliner.name}</span>
            <span style={{ fontSize: 30, color: C.pink, letterSpacing: 2 }}>AO VIVO</span>
          </div>
          {guestLine ? (
            <div style={{ display: "flex", gap: 14, marginTop: 4, fontSize: guestSize, fontWeight: 900, whiteSpace: "nowrap" }}>
              <span style={{ color: C.pink }}>+</span>
              <span>{guestLine}</span>
            </div>
          ) : null}
        </div>

        {/* selo de preço */}
        <div
          style={{
            position: "absolute",
            right: 80,
            top: 230,
            width: 290,
            height: 290,
            borderRadius: 999,
            backgroundColor: C.cream,
            color: C.grape,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            transform: "rotate(-10deg)",
            boxShadow: "0 20px 60px rgba(19,4,42,0.5)",
          }}
        >
          {/* Sem preço: a imagem é estática e o preço muda por data/lote. */}
          <span style={{ fontSize: 26, fontWeight: 900 }}>INGRESSOS</span>
          <span style={{ fontSize: 50, fontWeight: 900, color: C.violet, letterSpacing: -2, whiteSpace: "nowrap" }}>
            ONLINE
          </span>
          <span style={{ fontSize: 22, fontWeight: 900 }}>QR NA HORA</span>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: font ? [{ name: "Unbounded", data: font, weight: 900, style: "normal" }] : undefined,
    },
  );
}
