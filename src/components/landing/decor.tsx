import { cn } from "@/components/ui/primitives";

/**
 * Elementos decorativos (server components, só CSS/SVG — zero JS no cliente).
 * Todos são aria-hidden; as animações CSS são desligadas pelo
 * `prefers-reduced-motion` global em globals.css.
 */

/**
 * Selo redondo com texto girando (inspirado no selo "UGC" da arte).
 * `id` precisa ser único na página (usado pelo <textPath>).
 */
export function Stamp({
  id,
  text = "AO VIVO • FORRÓ ELETRÔNICO • ",
  center = "★",
  className,
}: {
  id: string;
  text?: string;
  center?: string;
  className?: string;
}) {
  return (
    <div aria-hidden className={cn("relative grid place-items-center", className)}>
      <svg viewBox="0 0 120 120" className="absolute inset-0 size-full animate-spin [animation-duration:18s]">
        <defs>
          <path id={id} d="M60 60m-44 0a44 44 0 1 1 88 0a44 44 0 1 1-88 0" />
        </defs>
        <circle cx="60" cy="60" r="58" fill="currentColor" />
        <text className="fill-night font-display text-[10.5px] font-bold">
          {/* textLength = circunferência (2π·44) → o texto fecha o círculo certinho */}
          <textPath href={`#${id}`} textLength={276} lengthAdjust="spacing">
            {text}
          </textPath>
        </text>
      </svg>
      <span className="relative font-script text-2xl leading-none text-night">{center}</span>
    </div>
  );
}

/** Uma onda (período de 80 unidades) que se repete sem emenda. */
function WaveTile({ strokeWidth }: { strokeWidth: number }) {
  return (
    <svg viewBox="0 0 160 40" fill="none" className="h-full w-auto flex-none" preserveAspectRatio="none">
      <path
        d="M0 20 Q20 2 40 20 T80 20 T120 20 T160 20"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Faixa de linha ondulada branca que "escorre" na horizontal (animate-wave
 * desloca -50%, por isso o conteúdo é duplicado).
 */
export function WaveBand({
  className,
  strokeWidth = 6,
  duration = "6s",
  reverse = false,
}: {
  className?: string;
  strokeWidth?: number;
  duration?: string;
  reverse?: boolean;
}) {
  const tiles = Array.from({ length: 24 });
  return (
    <div aria-hidden className={cn("pointer-events-none overflow-hidden", className)}>
      <div
        className="flex h-full w-max animate-wave will-change-transform"
        style={{ animationDuration: duration, animationDirection: reverse ? "reverse" : "normal" }}
      >
        {tiles.map((_, i) => (
          <WaveTile key={i} strokeWidth={strokeWidth} />
        ))}
      </div>
    </div>
  );
}

/** Faixa de letreiro infinito inclinada ("FORRÓ ELETRÔNICO • RDEZ • AO VIVO •"). */
export function Marquee({
  items,
  className,
  tilt = "-rotate-2",
  duration = "28s",
  reverse = false,
}: {
  items: string[];
  className?: string;
  tilt?: string;
  duration?: string;
  reverse?: boolean;
}) {
  // Repete o bloco para cobrir telas largas; a lista inteira é duplicada para o loop de -50%.
  const block = [...items, ...items, ...items];
  const row = (key: string) => (
    <ul key={key} className="flex flex-none items-center">
      {block.map((t, i) => (
        <li key={i} className="flex items-center gap-5 px-5">
          <span>{t}</span>
          <svg viewBox="0 0 24 24" className="size-5 flex-none text-pink" aria-hidden>
            <path fill="currentColor" d="M12 0c.9 6.6 4.5 10.6 12 12-7.5 1.4-11.1 5.4-12 12-.9-6.6-4.5-10.6-12-12C7.5 10.6 11.1 6.6 12 0Z" />
          </svg>
        </li>
      ))}
    </ul>
  );
  return (
    <div aria-hidden className={cn("relative z-10 mx-[-8vw] overflow-hidden py-3.5 shadow-glow", tilt, className)}>
      <div
        className="flex w-max animate-wave font-display text-lg font-black uppercase tracking-tight will-change-transform sm:text-2xl"
        style={{ animationDuration: duration, animationDirection: reverse ? "reverse" : "normal" }}
      >
        {row("a")}
        {row("b")}
      </div>
    </div>
  );
}
