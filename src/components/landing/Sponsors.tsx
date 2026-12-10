import Image from "next/image";
import { EVENT } from "@/config/event";
import { Container } from "@/components/ui/primitives";
import { Reveal } from "./motion";
import { SectionHeading } from "./SectionHeading";

/** Patrocinadores: grade de logos (cada arquivo já é quadrado, com o fundo da marca; centralizados, quebram linha sozinhos). */
export function Sponsors() {
  const sponsors = EVENT.sponsors;
  if (sponsors.length === 0) return null;
  return (
    <section id="patrocinadores" aria-labelledby="patrocinadores-title" className="relative scroll-mt-16 py-16 sm:py-24">
      <Container>
        <SectionHeading id="patrocinadores-title" kicker="quem faz acontecer" title="Patrocinadores" compact />
        <ul className="mt-8 flex flex-wrap justify-center gap-3 sm:gap-4">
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
