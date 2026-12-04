import type { ReactNode } from "react";
import { cn } from "@/components/ui/primitives";

/**
 * Etiqueta arredondada com tons fixos. Usada no lugar de <Pill> quando precisamos
 * trocar as cores: `cn` não resolve conflitos de classes Tailwind, então
 * sobrescrever bg/text do Pill via className não é confiável.
 */
const TONES = {
  glass: "bg-night/60 text-cream ring-1 ring-white/15 backdrop-blur",
  pink: "bg-pink text-night",
  cream: "bg-cream text-grape",
  night: "bg-night text-cream",
  danger: "bg-danger/15 text-danger ring-1 ring-danger/40",
} as const;

export function Tag({
  children,
  tone = "glass",
  className,
}: {
  children: ReactNode;
  tone?: keyof typeof TONES;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider",
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
