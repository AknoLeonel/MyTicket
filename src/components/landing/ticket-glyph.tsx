/**
 * Ícone do app (ingresso rosa sobre roxo) para next/og — usado por
 * src/app/icon.tsx e src/app/apple-icon.tsx. Só estilos inline (Satori).
 */
export function TicketGlyphIcon({ size, rounded }: { size: number; rounded: boolean }) {
  // Sem cantos arredondados (maskable/iOS) o glifo encolhe para caber na "zona segura".
  const glyph = Math.round(size * (rounded ? 0.66 : 0.56));
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#2a0b52",
        backgroundImage: "linear-gradient(145deg, #8b3dff 0%, #4a1590 55%, #13042a 100%)",
        borderRadius: rounded ? Math.round(size * 0.22) : 0,
      }}
    >
      <svg width={glyph} height={glyph} viewBox="0 0 24 24">
        <path
          fill="#ff5fc8"
          d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4V7Zm9 1.5-.9 1.9-2.1.3 1.5 1.5-.4 2.1 1.9-1 1.9 1-.4-2.1 1.5-1.5-2.1-.3-.9-1.9Z"
        />
      </svg>
    </div>
  );
}
