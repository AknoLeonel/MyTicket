import Image from "next/image";
import { EVENT } from "@/config/event";
import { Container } from "@/components/ui/primitives";
import { Reveal } from "./motion";
import { SectionHeading } from "./SectionHeading";

/** Patrocinadores: o principal em faixa larga e os demais em grade de logos (cada arquivo já é quadrado, com o fundo da marca; centralizados, quebram linha sozinhos). */
export function Sponsors() {
  const featured = EVENT.sponsors.filter((s) => s.featured);
  const sponsors = EVENT.sponsors.filter((s) => !s.featured);
  if (EVENT.sponsors.length === 0) return null;
  return (
    <section id="patrocinadores" aria-labelledby="patrocinadores-title" className="relative scroll-mt-16 py-16 sm:py-24">
      <Container>
        <SectionHeading id="patrocinadores-title" kicker="quem faz acontecer" title="Patrocinadores" compact />
        <ul className="mt-8 flex flex-wrap justify-center gap-3 sm:gap-4">
          {featured.map((s) => (
            <li key={s.name} className="flex w-full justify-center">
              <Reveal className="w-full max-w-3xl">
                <div className="relative aspect-[16/5] overflow-hidden rounded-[1.25rem] ring-2 ring-white/25">
                  <Image src={s.logo} alt={s.name} fill sizes="(min-width: 768px) 768px, 95vw" className="object-cover" />
                </div>
              </Reveal>
            </li>
          ))}
          {sponsors.map((s, i) => (
            <li key={s.name} className="w-[calc(50%-0.375rem)] sm:w-44 lg:w-36">
              <Reveal delay={i * 0.05} className="h-full">
                <div className="relative aspect-square overflow-hidden rounded-[1.25rem] ring-1 ring-white/15">
                  <Image src={s.logo} alt={s.name} fill sizes="(min-width: 640px) 176px, 45vw" className="object-cover" />
                </div>
              </Reveal>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
