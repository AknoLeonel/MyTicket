import Image from "next/image";
import { EVENT } from "@/config/event";
import { Container } from "@/components/ui/primitives";
import { Reveal } from "./motion";
import { SectionHeading } from "./SectionHeading";

/** Patrocinadores: grade de logos (cada arquivo já é quadrado, com o fundo da marca). */
export function Sponsors() {
  const sponsors = EVENT.sponsors;
  if (sponsors.length === 0) return null;
  return (
    <section id="patrocinadores" aria-labelledby="patrocinadores-title" className="relative scroll-mt-16 py-16 sm:py-24">
      <Container>
        <SectionHeading id="patrocinadores-title" kicker="quem faz acontecer" title="Patrocinadores" compact />
        <ul className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
          {sponsors.map((s, i) => (
            <li key={s.name} className={i === sponsors.length - 1 && sponsors.length % 2 === 1 ? "col-span-2 sm:col-span-1" : undefined}>
              <Reveal delay={i * 0.05} className="h-full">
                <div className="relative mx-auto aspect-square max-w-48 overflow-hidden rounded-[1.25rem] ring-1 ring-white/15 sm:max-w-none">
                  <Image src={s.logo} alt={s.name} fill sizes="(min-width: 1024px) 200px, (min-width: 640px) 30vw, 45vw" className="object-cover" />
                </div>
              </Reveal>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
