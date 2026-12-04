import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

/**
 * Primitivas visuais compartilhadas. Use-as em todas as telas para manter a
 * identidade consistente. Server components (sem "use client").
 */

export function cn(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

const base =
  "relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-full font-display font-bold tracking-tight transition-[transform,background-color,box-shadow,opacity] duration-200 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 select-none";
const variants = {
  primary: "bg-pink text-night shadow-pink hover:bg-pink-soft",
  secondary: "bg-cream text-grape hover:bg-white",
  ghost: "bg-white/5 text-cream ring-1 ring-white/15 hover:bg-white/10",
  violet: "bg-violet text-cream shadow-glow hover:bg-violet-soft",
} as const;
const sizes = {
  md: "h-12 px-6 text-sm",
  lg: "h-14 px-8 text-base",
  sm: "h-10 px-4 text-xs",
} as const;

type Variant = keyof typeof variants;
type Size = keyof typeof sizes;

export function buttonClass(variant: Variant = "primary", size: Size = "md", extra?: string) {
  return cn(base, variants[variant], sizes[size], extra);
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: Variant; size?: Size }) {
  return <button className={buttonClass(variant, size, className)} {...props} />;
}

export function ButtonLink({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}

export function Container({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("mx-auto w-full max-w-6xl px-5 sm:px-8", className)}>{children}</div>;
}

/** Selo/etiqueta pequena (ex: "1º LOTE", "Mídia Kit" da arte). */
export function Pill({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full bg-night/60 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-cream ring-1 ring-white/15 backdrop-blur",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn("rounded-(--radius-card) bg-grape/70 p-5 ring-1 ring-white/10 backdrop-blur sm:p-7", className)}>
      {children}
    </div>
  );
}

/** Linha ondulada branca característica da arte. */
export function Squiggle({ className, strokeWidth = 7 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 240 40" fill="none" aria-hidden className={className}>
      <path
        d="M4 20c14-16 26-16 40 0s26 16 40 0 26-16 40 0 26 16 40 0 26-16 40 0 26 16 32 6"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Blob orgânico rosa (fundo dos retratos na arte). */
export function Blob({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 200" aria-hidden className={className}>
      <path
        fill="currentColor"
        d="M47.5,-58.9C60.1,-47.4,68.2,-30.9,71.4,-13.4C74.6,4.1,72.9,22.7,63.4,36.2C53.9,49.7,36.6,58.2,18.3,64.6C0,71,-19.3,75.4,-36.2,69.4C-53.1,63.4,-67.6,47,-73.2,28.3C-78.8,9.6,-75.5,-11.4,-66,-28.4C-56.5,-45.4,-40.8,-58.4,-24.6,-68.6C-8.4,-78.8,8.3,-86.2,23.4,-82.6C38.5,-79,52,-64.4,47.5,-58.9Z"
        transform="translate(100 100)"
      />
    </svg>
  );
}

/** Estrela de 4 pontas (brilho da arte). */
export function Sparkle({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className}>
      <path fill="currentColor" d="M12 0c.9 6.6 4.5 10.6 12 12-7.5 1.4-11.1 5.4-12 12-.9-6.6-4.5-10.6-12-12C7.5 10.6 11.1 6.6 12 0Z" />
    </svg>
  );
}

/** Logotipo textual da plataforma. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-display text-lg font-black tracking-tight", className)}>
      <span className="grid size-8 place-items-center rounded-xl bg-pink text-night shadow-pink">
        <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
          <path
            fill="currentColor"
            d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4V7Zm9 1.5-.9 1.9-2.1.3 1.5 1.5-.4 2.1 1.9-1 1.9 1-.4-2.1 1.5-1.5-2.1-.3-.9-1.9Z"
          />
        </svg>
      </span>
      My<span className="text-pink">Ticket</span>
    </span>
  );
}
