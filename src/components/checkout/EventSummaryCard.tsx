import { EVENT } from "@/config/event";
import { lineupText } from "@/components/landing/content";
import { formatDateLong, formatTime, capitalizeFirst } from "@/lib/format";
import { cn, Pill, Sparkle, Squiggle } from "@/components/ui/primitives";

/** Resumo do evento (nome, data, local). Estático — entra no shell prerenderizado. */
export function EventSummaryCard({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-(--radius-card) bg-violet p-5 text-cream shadow-glow sm:p-6",
        className,
      )}
    >
      <div aria-hidden className="pointer-events-none absolute -right-10 -top-12 size-40 rounded-full bg-pink/60 blur-2xl" />
      <Squiggle className="pointer-events-none absolute -bottom-2 -left-6 w-44 text-white/25" strokeWidth={6} />
      <Sparkle className="pointer-events-none absolute right-5 top-5 size-5 text-cream/90" />

      <Pill className="bg-night/40">Show ao vivo</Pill>
      <h2 className="mt-3 font-display text-2xl font-black uppercase leading-none tracking-tight">
        {EVENT.name}{" "}
        <span className="font-script text-3xl font-normal normal-case text-pink-soft">{EVENT.edition}</span>
      </h2>
      <p className="mt-1 text-sm text-lilac">{lineupText}</p>

      <dl className="relative mt-4 grid gap-2.5 text-sm">
        <div className="flex items-start gap-2.5">
          <dt className="sr-only">Data</dt>
          <CalendarIcon />
          <dd>
            {capitalizeFirst(formatDateLong(EVENT.startsAt))}
            <span className="block text-lilac">
              Portões {formatTime(EVENT.doorsOpenAt)} · Show {formatTime(EVENT.startsAt)}
            </span>
          </dd>
        </div>
        <div className="flex items-start gap-2.5">
          <dt className="sr-only">Local</dt>
          <PinIcon />
          <dd>
            {EVENT.venue.name}
            <span className="block text-lilac">
              {EVENT.venue.city} — {EVENT.venue.state}
            </span>
          </dd>
        </div>
        <div className="flex items-start gap-2.5">
          <dt className="sr-only">Classificação</dt>
          <InfoIcon />
          <dd>Classificação {EVENT.minAge}+ · documento com foto na entrada</dd>
        </div>
      </dl>
    </div>
  );
}

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" className="mt-0.5 size-4 shrink-0 text-pink-soft" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4M16 3v4" strokeLinecap="round" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" className="mt-0.5 size-4 shrink-0 text-pink-soft" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <path d="M12 21s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12Z" />
      <circle cx="12" cy="9" r="2.5" />
    </svg>
  );
}

function InfoIcon() {
  return (
    <svg viewBox="0 0 24 24" className="mt-0.5 size-4 shrink-0 text-pink-soft" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" strokeLinecap="round" />
    </svg>
  );
}
