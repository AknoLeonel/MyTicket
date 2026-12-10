import { Suspense, type ReactNode } from "react";
import Image from "next/image";
import { EVENT } from "@/config/event";
import { formatBRLShort, formatDateShort, formatDayMonth, formatLastDay, formatTime } from "@/lib/format";
import { Blob, ButtonLink, Container, Sparkle } from "@/components/ui/primitives";
import { Tag } from "./Tag";
import { WaveBand } from "./decor";
import { SettleIn, Stagger, StaggerItem } from "./motion";
import { loadLandingData } from "./data";
import { fallbackCurrentLot, isLastOnes } from "./lot-status";
import { guests, hasUnannouncedGuests, headliner, surpriseText } from "./content";
import { ArrowGlyph } from "./icons";


/**
 * Hero — primeira dobra (pensado para 375×812). Título e CTA vêm no shell
 * estático; preço e aviso do lote chegam por streaming (Suspense).
 */
export function Hero() {
  return (
    <section
      id="inicio"
      aria-labelledby="hero-title"
      className="relative isolate overflow-hidden bg-brand pb-24 pt-5 sm:pb-32 sm:pt-10"
    >
      <HeroDecor />

      <Container className="relative">
        <div className="grid items-center gap-10 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="min-w-0">
            <Stagger className="flex flex-wrap gap-2">
              <StaggerItem>
                <Tag tone="pink">
                  <CalendarGlyph /> {formatDateShort(EVENT.startsAt).replace(".", "")}
                </Tag>
              </StaggerItem>
              <StaggerItem>
                <Tag>
                  <PinGlyph /> {EVENT.venue.city} • {EVENT.venue.state}
                </Tag>
              </StaggerItem>
              <StaggerItem>
                <Tag>{formatTime(EVENT.startsAt)}</Tag>
              </StaggerItem>
            </Stagger>

            <SettleIn className="relative mt-5 sm:mt-7">
              <h1
                id="hero-title"
                className="font-display text-[clamp(3.2rem,15vw,7rem)] font-black uppercase leading-[0.84] tracking-[-0.045em] text-cream"
              >
                {/* Ano ao lado de "FORRÓ"; "ELETRO" na linha de baixo, no mesmo tamanho. */}
                <span className="block">
                  Forró
                  <span className="sr-only"> </span>
                  <span className="ml-3 inline-block -rotate-6 align-[0.3em] font-script text-[0.5em] font-normal normal-case tracking-normal text-pink drop-shadow-[0_6px_0_rgb(19_4_42/0.6)]">
                    {EVENT.edition}
                  </span>
                </span>
                <span className="sr-only"> </span>
                <span className="block">Eletro</span>
              </h1>
              <Sparkle className="absolute -top-3 right-[8%] size-7 animate-float text-pink-soft sm:size-10" />
            </SettleIn>

            <Stagger className="mt-4">
              <StaggerItem>
                <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-sm font-semibold uppercase tracking-[0.2em] text-lilac">com</span>
                  <span className="text-gradient font-display text-4xl font-black uppercase tracking-tight sm:text-5xl">
                    {headliner.name}
                  </span>
                  <span className="-rotate-3 font-script text-3xl text-pink-soft sm:text-4xl">ao vivo</span>
                </p>
                {(guests.length > 0 || surpriseText || hasUnannouncedGuests) && (
                  <p className="mt-1 flex flex-wrap items-baseline gap-x-2 font-display text-xl font-black uppercase tracking-tight text-cream sm:text-2xl">
                    <span aria-hidden className="text-pink">+</span>
                    {guests.map((g, i) => (
                      <span key={g.name} className="whitespace-nowrap">
                        {i > 0 && <span aria-hidden className="text-pink">+ </span>}
                        {g.name}
                      </span>
                    ))}
                    {surpriseText && (
                      <a href="#line-up" className="underline decoration-pink decoration-wavy decoration-2 underline-offset-4">
                        {guests.length > 0 ? `+ ${surpriseText}` : surpriseText}
                      </a>
                    )}
                    {hasUnannouncedGuests && (
                      <span className="font-script text-2xl font-normal normal-case tracking-normal text-pink-soft">
                        {guests.length > 0 ? "e convidados" : "convidados"}
                      </span>
                    )}
                  </p>
                )}
              </StaggerItem>

              <StaggerItem className="mt-6 max-w-md">
                <Suspense fallback={<HeroLiveSkeleton />}>
                  <HeroLive />
                </Suspense>
              </StaggerItem>

              <StaggerItem className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
                <ButtonLink href="/checkout" size="lg" className="w-full sm:w-auto">
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-y-0 left-0 w-1/3 animate-shine bg-white/45 blur-md"
                  />
                  <span className="relative">Garantir meu ingresso</span>
                  <ArrowGlyph />
                </ButtonLink>
                <ButtonLink href="#line-up" variant="ghost" size="lg" className="w-full sm:w-auto">
                  Ver line-up
                </ButtonLink>
              </StaggerItem>
            </Stagger>
          </div>

          {/* Coluna de arte (desktop): blob + selo, puramente decorativa */}
          <div aria-hidden className="relative hidden aspect-square lg:block">
            <Blob className="absolute inset-0 size-full animate-float text-pink" />
            <div className="absolute inset-[14%] grid place-items-center overflow-hidden rounded-full bg-night/30 ring-4 ring-white/25">
              {headliner.image ? (
                <Image src={headliner.image} alt="" fill sizes="420px" className="object-cover" priority />
              ) : (
                <span className="font-display text-[5rem] font-black leading-none tracking-tighter text-night">
                  {headliner.name}
                </span>
              )}
            </div>
            <Sparkle className="absolute left-[6%] top-[10%] size-12 animate-float text-cream [animation-delay:-2s]" />
            <Sparkle className="absolute bottom-[8%] right-[10%] size-8 animate-float text-lilac [animation-delay:-4s]" />
          </div>
        </div>
      </Container>

      {/* Ondas brancas da arte */}
      <WaveBand className="absolute inset-x-0 bottom-6 h-9 text-cream/90" strokeWidth={6} duration="7s" />
      <WaveBand className="absolute inset-x-0 bottom-0 h-6 text-pink/70" strokeWidth={5} duration="11s" reverse />
    </section>
  );
}

function HeroDecor() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
      <Blob className="absolute -right-28 -top-20 size-80 animate-float text-pink/80 blur-[2px] sm:size-[28rem] lg:hidden" />
      <Blob className="absolute -bottom-24 -left-32 size-80 animate-float text-violet/60 [animation-delay:-3s] sm:size-[30rem]" />
      <Sparkle className="absolute left-[8%] top-[42%] size-4 animate-float text-cream/80 [animation-delay:-1s]" />
      <Sparkle className="absolute right-[12%] top-[36%] size-6 animate-float text-cream [animation-delay:-5s] lg:hidden" />
      <Sparkle className="absolute bottom-[22%] right-[6%] size-5 animate-float text-pink-soft [animation-delay:-2.5s]" />
      {/* granulação suave para dar textura ao roxo */}
      <div className="absolute inset-0 opacity-[0.07] mix-blend-overlay [background-image:radial-gradient(rgb(255_255_255)_1px,transparent_1px)] [background-size:4px_4px]" />
    </div>
  );
}

/** Preço do lote vigente + aviso de urgência (dados ao vivo). */
async function HeroLive() {
  const { availability: av, salesOpen } = await loadLandingData();

  if (av?.soldOut) {
    return (
      <LiveShell>
        <p className="font-display text-2xl font-black uppercase text-pink">
          {av.salesClosed ? "Vendas encerradas" : "Ingressos esgotados"}
        </p>
        <p className="mt-1 text-sm text-lilac">Obrigado, Formosa! Fale com a gente no WhatsApp.</p>
      </LiveShell>
    );
  }

  const lot = av?.currentLot ?? fallbackCurrentLot();
  const lotDef = EVENT.lots.find((l) => l.id === lot.id);
  // Lote com quantidade própria (ex.: 50 promocionais): aviso de urgência, sem mostrar quantos sobram.
  const remainingInLot = av?.currentLot?.limited ? av.currentLot.remainingInLot : null;
  const next = av ? av.nextLot : null;
  const nextWhen = next?.startsAt ? ` em ${formatDayMonth(next.startsAt)}` : "";
  const lastOnes = isLastOnes(remainingInLot, lotDef?.quantity);
  const until = lotDef?.endsAt ? formatLastDay(lotDef.endsAt) : null;
  // Aviso de urgência: lote limitado por quantidade, ou com data de virada e preço seguinte.
  const limited = remainingInLot !== null;
  const showUrgency = salesOpen && (limited || (until !== null && next !== null));

  return (
    <LiveShell>
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-lilac">
            <span className="relative flex size-2">
              <span className={`absolute inline-flex size-full animate-ping rounded-full opacity-75 ${salesOpen ? "bg-success" : "bg-warning"}`} />
              <span className={`relative inline-flex size-2 rounded-full ${salesOpen ? "bg-success" : "bg-warning"}`} />
            </span>
            {salesOpen ? `${lot.name} • vendas abertas` : `${lot.name} • vendas em breve`}
          </p>
          <p className="mt-1 font-display font-black leading-none text-cream">
            {!av && <span className="mr-1 text-sm font-bold text-lilac">a partir de</span>}
            <span className="whitespace-nowrap text-[2.6rem] tracking-tight sm:text-5xl">{formatBRLShort(lot.priceCents)}</span>
            <span className="ml-1.5 text-sm font-bold text-lilac">/ingresso</span>
          </p>
        </div>
        {next && (
          <p className="shrink-0 whitespace-nowrap text-right text-xs leading-tight text-lilac">
            depois
            <br />
            <span className="font-display text-base font-bold text-cream/80 line-through decoration-pink decoration-2">
              {formatBRLShort(next.priceCents)}
            </span>
          </p>
        )}
      </div>

      {showUrgency && (
        <div className="mt-4 flex items-start gap-3 rounded-2xl bg-gradient-to-r from-pink/25 to-violet/20 p-3 ring-1 ring-pink/40">
          <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-pink text-night">
            <FlameGlyph />
          </span>
          <p className="text-sm leading-snug text-cream/90">
            <strong className="block font-display text-base font-black uppercase tracking-tight text-cream">
              {!limited
                ? `${formatBRLShort(lot.priceCents)} só até ${until}!`
                : lastOnes
                  ? `Últimos ingressos a ${formatBRLShort(lot.priceCents)}!`
                  : "Esse preço vai acabar rápido"}
            </strong>
            {limited ? <>Quantidade limitada{until ? `, só até ${until}` : ""}.</> : "Não deixa pra depois."}
            {next ? (
              <>
                {" "}
                {limited ? "Esgotou, sobe" : "Depois sobe"} para{" "}
                <strong className="text-pink-soft">{formatBRLShort(next.priceCents)}</strong>.
              </>
            ) : null}
          </p>
        </div>
      )}
      {!showUrgency && next && (
        <p className="mt-3 text-sm text-cream/90">
          Garanta antes da virada: <strong className="text-pink-soft">{formatBRLShort(next.priceCents)}</strong>
          {nextWhen}.
        </p>
      )}
    </LiveShell>
  );
}

function LiveShell({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-3xl bg-night/55 p-4 ring-1 ring-white/15 backdrop-blur-md sm:p-5">{children}</div>
  );
}

function HeroLiveSkeleton() {
  return (
    <LiveShell>
      <div className="animate-pulse" aria-label="Carregando lote vigente" role="status">
        <div className="h-3 w-40 rounded-full bg-white/15" />
        <div className="mt-3 h-11 w-32 rounded-xl bg-white/15" />
        <div className="mt-4 h-14 w-full rounded-2xl bg-white/10" />
      </div>
    </LiveShell>
  );
}

function FlameGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="size-5 motion-safe:animate-pulse" fill="currentColor" aria-hidden>
      <path d="M12 2c.6 3.2-1.4 4.9-2.9 6.5C7.6 10 6 11.8 6 14.6A6 6 0 0 0 12 21a6 6 0 0 0 6-6.2c0-2.3-1-4.1-2.3-5.5-.3 1.6-1.1 2.8-2.4 3.3.6-3.6-.2-7.3-1.3-10.6Zm0 17a2.8 2.8 0 0 1-2.8-2.8c0-1.6 1.1-2.6 2.2-3.7.3 1.2 1 2 1.9 2.5.9.5 1.5 1.3 1.5 2.3A2.8 2.8 0 0 1 12 19Z" />
    </svg>
  );
}

function CalendarGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} aria-hidden>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4M16 3v4" strokeLinecap="round" />
    </svg>
  );
}

function PinGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} aria-hidden>
      <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z" strokeLinejoin="round" />
      <circle cx="12" cy="9.5" r="2.5" />
    </svg>
  );
}
