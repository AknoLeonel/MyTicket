import { EVENT } from "@/config/event";
import { Container } from "@/components/ui/primitives";
import { Reveal } from "./motion";
import { SectionHeading } from "./SectionHeading";

/** Pontos de venda oficiais (venda presencial na cidade). */
export function SalesPoints() {
  const points = EVENT.salesPoints;
  if (points.length === 0) return null;
  return (
    <section id="pontos-de-venda" aria-labelledby="pontos-de-venda-title" className="relative scroll-mt-16 py-16 sm:py-24">
      <Container>
        <SectionHeading id="pontos-de-venda-title" kicker="prefere comprar pessoalmente?" title="Pontos de venda" compact />
        <p className="mt-4 max-w-xl text-lilac">
          Ingressos também à venda nos pontos oficiais em {EVENT.venue.city}. Garanta o seu antes e não deixe para a última hora!
        </p>
        <ul className="mt-8 grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-3">
          {points.map((name, i) => (
            <li key={name}>
              <Reveal delay={i * 0.04} className="h-full">
                <div className="flex h-full items-center gap-3 rounded-(--radius-card) bg-grape/70 px-4 py-3.5 ring-1 ring-white/10">
                  <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-pink text-night">
                    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2.5}>
                      <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" />
                      <circle cx="12" cy="9.5" r="2.5" />
                    </svg>
                  </span>
                  <span className="font-display text-base font-bold leading-snug text-cream">{name}</span>
                </div>
              </Reveal>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
