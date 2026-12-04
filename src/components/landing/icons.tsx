/** Ícones inline (SVG) da landing — sem dependências. */

export function ArrowGlyph({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`relative ${className}`} fill="none" stroke="currentColor" strokeWidth={2.75} aria-hidden>
      <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
