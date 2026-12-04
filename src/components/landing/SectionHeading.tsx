import { Squiggle, cn } from "@/components/ui/primitives";
import { Reveal } from "./motion";

/** Título de seção: "kicker" manuscrito + título display + onda. */
export function SectionHeading({
  id,
  kicker,
  title,
  align = "left",
  className,
}: {
  id: string;
  kicker: string;
  title: string;
  align?: "left" | "center";
  className?: string;
}) {
  return (
    <Reveal className={cn(align === "center" && "text-center", className)}>
      <p className="-rotate-2 font-script text-2xl text-pink sm:text-3xl">{kicker}</p>
      <h2
        id={id}
        className="mt-2 font-display text-4xl font-black uppercase leading-[0.9] tracking-[-0.03em] text-cream sm:text-6xl"
      >
        {title}
      </h2>
      <Squiggle className={cn("mt-3 h-5 w-28 text-pink", align === "center" && "mx-auto")} strokeWidth={8} />
    </Reveal>
  );
}
