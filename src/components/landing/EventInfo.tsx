import type { ReactNode } from "react";
import { EVENT } from "@/config/event";
import { formatDateLong, formatTime, capitalizeFirst } from "@/lib/format";
import { Container } from "@/components/ui/primitives";
import { Reveal } from "./motion";
import { SectionHeading } from "./SectionHeading";

/** Informações práticas: data, horários, local e classificação. */
export function EventInfo() {
  const v = EVENT.venue;
  return (
    <section id="informacoes" aria-labelledby="informacoes-title" className="relative scroll-mt-16 py-20 sm:py-28">
      <Container>
        <SectionHeading id="informacoes-title" kicker="anota aí" title="Informações" />
        <dl className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <InfoItem label="Data" icon={<CalendarIcon />} delay={0}>
            {capitalizeFirst(formatDateLong(EVENT.startsAt))}
          </InfoItem>
          <InfoItem label="Horários" icon={<ClockIcon />} delay={0.06}>
            Portões {formatTime(EVENT.doorsOpenAt)}
            <br />
            Show {formatTime(EVENT.startsAt)}
          </InfoItem>
          <InfoItem label="Local" icon={<PinIcon />} delay={0.12}>
            {v.name}
            <br />
            <span className="text-lilac">
              {v.address}
              <br />
              {v.city} • {v.state}
            </span>
            <a
              href={v.mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 flex min-h-11 items-center gap-1.5 text-sm font-bold text-pink underline-offset-4 hover:underline"
            >
              Abrir no mapa
              <span aria-hidden>↗</span>
              <span className="sr-only">(abre em nova aba)</span>
            </a>
          </InfoItem>
          <InfoItem label="Classificação" icon={<AgeIcon />} delay={0.18}>
            Proibido para menores de {EVENT.minAge} anos
            <br />
            <span className="text-sm text-lilac">Documento com foto obrigatório</span>
          </InfoItem>
        </dl>
      </Container>
    </section>
  );
}

function InfoItem({
  label,
  icon,
  children,
  delay,
}: {
  label: string;
  icon: ReactNode;
  children: ReactNode;
  delay: number;
}) {
  return (
    // Reveal renderiza um único <div> — o agrupador permitido de dt/dd dentro de <dl>.
    <Reveal delay={delay} className="h-full rounded-(--radius-card) bg-grape/70 p-5 ring-1 ring-white/10">
      <dt className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-pink">
        {icon}
        {label}
      </dt>
      <dd className="mt-3 font-display text-base font-bold leading-snug text-cream">{children}</dd>
    </Reveal>
  );
}

const iconProps = {
  viewBox: "0 0 24 24",
  className: "size-4",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.5,
  "aria-hidden": true,
} as const;

function CalendarIcon() {
  return (
    <svg {...iconProps}>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4M16 3v4" strokeLinecap="round" />
    </svg>
  );
}
function ClockIcon() {
  return (
    <svg {...iconProps}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" strokeLinecap="round" />
    </svg>
  );
}
function PinIcon() {
  return (
    <svg {...iconProps}>
      <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z" strokeLinejoin="round" />
      <circle cx="12" cy="9.5" r="2.5" />
    </svg>
  );
}
function AgeIcon() {
  return (
    <svg {...iconProps}>
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <circle cx="9" cy="11" r="2" />
      <path d="M6 16c.6-1.4 1.7-2 3-2s2.4.6 3 2M15 10h3M15 13h3" strokeLinecap="round" />
    </svg>
  );
}
