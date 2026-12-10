import Image from "next/image";
import type { Artist } from "@/config/event";
import { Blob, Container, Sparkle, Squiggle, cn } from "@/components/ui/primitives";
import { Stamp } from "./decor";
import { Tag } from "./Tag";
import { Reveal } from "./motion";
import { SectionHeading } from "./SectionHeading";
import { guests, hasUnannouncedGuests, headliner, surprises } from "./content";

const GUEST_STYLES = [
  "from-violet to-plum",
  "from-pink/90 to-violet",
  "from-plum to-grape",
  "from-violet-soft/80 to-plum",
] as const;

/** Line-up: atração principal em destaque + convidados (foto/logo quando houver). */
export function Lineup() {
  return (
    <section id="line-up" aria-labelledby="line-up-title" className="relative scroll-mt-16 py-20 sm:py-28">
      <Container>
        <SectionHeading id="line-up-title" kicker="quem sobe no palco" title="Line-up" />

        <Reveal className="mt-10">
          <article className="relative isolate overflow-hidden rounded-[2rem] bg-gradient-to-br from-violet via-plum to-pink p-6 shadow-pink ring-1 ring-white/15 sm:p-10">
            <Blob className="absolute -bottom-24 -right-20 -z-10 size-80 text-pink/70 sm:size-[26rem]" />
            <Squiggle className="absolute -left-6 top-1/2 -z-10 w-72 -rotate-12 text-cream/25" strokeWidth={9} />
            <Sparkle className="absolute right-[38%] top-6 size-6 animate-float text-cream" />

            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <Tag tone="cream">Atração principal</Tag>
                {headliner.time && <SetTime time={headliner.time} />}
              </div>
              <Stamp
                id="stamp-headliner"
                text="AO VIVO • FORRÓ ELETRO • "
                center="✦"
                className="size-24 shrink-0 text-cream sm:size-32"
              />
            </div>

            <div className="mt-2 grid items-end gap-6 sm:mt-0 md:grid-cols-[1fr_auto]">
              <div>
                <h3 className="font-display text-[clamp(3.5rem,19vw,11rem)] font-black uppercase leading-[0.8] tracking-[-0.05em] text-cream drop-shadow-[0_8px_0_rgb(19_4_42/0.35)]">
                  {headliner.name}
                </h3>
                <p className="mt-4 font-script text-3xl text-night sm:text-4xl">{headliner.tagline}</p>
              </div>
              {headliner.image && <ArtistPhoto artist={headliner} className="size-48 sm:size-60" />}
            </div>

            {headliner.instagram && <InstagramLink href={headliner.instagram} name={headliner.name} />}
          </article>
        </Reveal>

        {(guests.length > 0 || surprises.length > 0 || hasUnannouncedGuests) && (
          <>
            <h3 className="mt-14 flex items-center gap-3 font-display text-lg font-bold uppercase tracking-tight text-lilac">
              <Sparkle className="size-4 text-pink" />{" "}
              {hasUnannouncedGuests ? "E convidados" : guests.length === 0 ? "Atrações surpresa" : "Também no palco"}
            </h3>
            <ul
              className={cn(
                "mt-5 grid gap-4",
                guests.length + surprises.length + (hasUnannouncedGuests ? 1 : 0) > 1 && "sm:grid-cols-2",
                guests.length + surprises.length + (hasUnannouncedGuests ? 1 : 0) > 2 && "lg:grid-cols-3",
              )}
            >
              {guests.map((a, i) => (
                <li key={a.name}>
                  <Reveal delay={i * 0.08} className="h-full">
                    <GuestCard
                      artist={a}
                      style={GUEST_STYLES[i % GUEST_STYLES.length]}
                      featured={guests.length === 1 && surprises.length === 0 && !hasUnannouncedGuests}
                    />
                  </Reveal>
                </li>
              ))}
              {surprises.map((a, i) => (
                <li key={`surpresa-${i}`}>
                  <Reveal delay={(guests.length + i) * 0.08} className="h-full">
                    <SurpriseCard artist={a} index={i} />
                  </Reveal>
                </li>
              ))}
              {hasUnannouncedGuests && (
                <li>
                  <Reveal delay={guests.length * 0.08} className="h-full">
                    <ComingSoonCard />
                  </Reveal>
                </li>
              )}
            </ul>
          </>
        )}
      </Container>
    </section>
  );
}

/**
 * Atração surpresa: "spoiler" com foto desfocada (arquivo já borrado, sem o nome)
 * ou silhueta. Nenhum dado real da atração chega à página.
 */
function SurpriseCard({ artist, index }: { artist: Artist; index: number }) {
  const image = artist.surprise?.image;
  return (
    <article className="group relative isolate flex h-full items-center gap-5 overflow-clip rounded-[1.5rem] bg-gradient-to-br from-night via-plum to-violet p-5 ring-1 ring-pink/40 sm:p-6">
      {/* faixa diagonal de "spoiler" */}
      <div
        aria-hidden
        className="absolute -right-10 top-5 -z-10 w-48 rotate-[18deg] bg-pink py-1 text-center font-display text-[10px] font-black uppercase tracking-[0.3em] text-night"
      >
        spoiler • spoiler
      </div>
      <div aria-hidden className="relative grid size-24 shrink-0 place-items-center overflow-hidden rounded-full ring-4 ring-pink/60 sm:size-28">
        {image ? (
          <Image src={image} alt="" fill sizes="112px" className="scale-110 object-cover" />
        ) : (
          <Blob className="absolute inset-0 size-full text-violet" />
        )}
        <span className="relative font-display text-5xl font-black text-cream drop-shadow-[0_3px_0_rgb(19_4_42/0.6)] motion-safe:animate-pulse">
          ?
        </span>
      </div>
      <div className="min-w-0">
        <p className="font-display text-sm font-bold uppercase tracking-[0.2em] text-pink-soft">
          {index === 0 ? "Próxima atração" : "E tem mais"}
        </p>
        <h4 className="mt-1 select-none font-display text-2xl font-black uppercase tracking-tight text-cream sm:text-3xl">
          <span aria-hidden className="rounded-md bg-cream/90 px-2 text-transparent">
            ??????
          </span>
          <span className="sr-only">{artist.name}</span>
        </h4>
        <p className="mt-2 font-script text-2xl text-cream/90">{artist.tagline}</p>
      </div>
      <Sparkle className="absolute bottom-4 right-5 size-4 animate-float text-pink/80" />
    </article>
  );
}

/** Convidados ainda não anunciados: um único card, sem nomes provisórios. */
function ComingSoonCard() {
  return (
    <article className="relative isolate flex h-full items-center gap-4 overflow-hidden rounded-[1.5rem] border-2 border-dashed border-white/20 bg-night/40 p-5">
      <div aria-hidden className="relative grid size-20 shrink-0 place-items-center">
        <Blob className="absolute inset-0 size-full text-violet" />
        <span className="relative font-display text-3xl font-black text-cream">+</span>
      </div>
      <div className="min-w-0">
        <p className="font-display text-xl font-black uppercase tracking-tight text-cream">Convidados</p>
        <p className="mt-0.5 font-script text-2xl text-pink-soft">em breve</p>
      </div>
      <Sparkle className="absolute right-4 top-4 size-4 text-pink/70" />
    </article>
  );
}

function GuestCard({ artist, style, featured }: { artist: Artist; style: string; featured?: boolean }) {
  const initial = artist.name.trim().charAt(0).toUpperCase();
  return (
    <article
      className={cn(
        "relative isolate flex h-full items-center gap-4 overflow-hidden rounded-[1.5rem] bg-gradient-to-br p-5 ring-1 ring-white/12",
        featured && "gap-5 p-6 sm:gap-8 sm:p-8",
        style,
      )}
    >
      {featured && <Sparkle className="absolute bottom-5 right-6 size-5 animate-float text-cream/80" />}
      {artist.image ? (
        <ArtistPhoto artist={artist} className={featured ? "size-28 shrink-0 sm:size-40" : "size-20 shrink-0"} />
      ) : (
        <div aria-hidden className="relative grid size-20 shrink-0 place-items-center">
          <Blob className="absolute inset-0 size-full text-pink" />
          <span className="relative font-display text-3xl font-black text-night">{initial}</span>
        </div>
      )}
      <div className="min-w-0">
        {artist.time && <SetTime time={artist.time} className="mb-2" />}
        {artist.logo ? (
          <h4 className="m-0">
            <Image
              src={artist.logo.src}
              alt={artist.name}
              width={artist.logo.width}
              height={artist.logo.height}
              className={cn("h-auto drop-shadow-[0_4px_0_rgb(19_4_42/0.35)]", featured ? "w-44 sm:w-72" : "w-36")}
            />
          </h4>
        ) : (
          <h4 className={cn("truncate font-display font-black uppercase tracking-tight text-cream", featured ? "text-3xl sm:text-5xl" : "text-xl")}>
            {artist.name}
          </h4>
        )}
        <p className={cn("mt-1 text-lilac", featured ? "font-script text-2xl text-cream/90 sm:text-3xl" : "text-sm")}>
          {artist.tagline}
        </p>
        {artist.instagram && <InstagramLink href={artist.instagram} name={artist.name} compact />}
      </div>
      <Squiggle className="absolute -bottom-3 -right-10 -z-10 w-40 text-white/10" />
    </article>
  );
}

/** Horário no palco (como na arte do line-up). */
function SetTime({ time, className }: { time: string; className?: string }) {
  return (
    <p className={cn("inline-flex items-center gap-1.5 rounded-full bg-night/45 px-3 py-1 font-display text-sm font-black uppercase tracking-wide text-cream ring-1 ring-white/20", className)}>
      <svg viewBox="0 0 24 24" className="size-3.5 text-pink-soft" fill="none" stroke="currentColor" strokeWidth={2.5} aria-hidden>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </svg>
      <span className="sr-only">Sobe no palco às </span>
      {time}
    </p>
  );
}

/** Foto real fornecida pelo organizador (em /public). Sem foto → card tipográfico. */
function ArtistPhoto({ artist, className }: { artist: Artist; className?: string }) {
  if (!artist.image) return null;
  return (
    <div className={cn("relative overflow-hidden rounded-full ring-4 ring-cream/80", className)}>
      <Image src={artist.image} alt={`Foto de ${artist.name}`} fill sizes="240px" className="object-cover" />
    </div>
  );
}

function InstagramLink({ href, name, compact }: { href: string; name: string; compact?: boolean }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "inline-flex min-h-11 items-center gap-2 font-semibold text-cream underline-offset-4 hover:underline",
        compact ? "mt-1 text-xs" : "mt-6 text-sm",
      )}
    >
      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.5" r="1" fill="currentColor" />
      </svg>
      Instagram de {name}
    </a>
  );
}
