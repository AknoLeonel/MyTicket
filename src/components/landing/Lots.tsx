import { Suspense } from "react";
import { EVENT } from "@/config/event";
import { formatBRLShort, formatDayMonth, formatLastDay } from "@/lib/format";
import { hasInfinitePay } from "@/lib/env";
import { ButtonLink, Container, Sparkle, cn } from "@/components/ui/primitives";
import { Reveal } from "./motion";
import { SectionHeading } from "./SectionHeading";
import { Tag } from "./Tag";
import { loadLandingData } from "./data";
import { lotViews, type LotState, type LotView, isLastOnes } from "./lot-status";
import { ArrowGlyph } from "./icons";

/** Seção de lotes/preços — status de cada lote vem ao vivo do estoque. */
export function Lots() {
  return (
    <section id="ingressos" aria-labelledby="ingressos-title" className="relative scroll-mt-16 py-20 sm:py-28">
      <Container>
        <SectionHeading id="ingressos-title" kicker="quanto antes, mais barato" title="Lotes e preços" />
        <p className="mt-4 max-w-xl text-base text-lilac">
          A virada é automática, por quantidade e por data. Quem compra primeiro paga menos. Até{" "}
          {EVENT.maxPerOrder} ingressos por pedido.
        </p>

        <Suspense fallback={<LotsSkeleton />}>
          <LotsLive />
        </Suspense>
      </Container>
    </section>
  );
}

async function LotsLive() {
  const { availability, salesOpen } = await loadLandingData();
  const lots = lotViews(availability);
  const live = availability !== null;
  const soldOut = availability?.soldOut ?? false;

  return (
    <>
      <ul className="mt-10 grid gap-5 md:grid-cols-2">
        {lots.map((lot, i) => (
          <li key={lot.id}>
            <Reveal delay={i * 0.1} className="h-full">
              <LotCard
                lot={lot}
                live={live}
                nextPriceCents={lots.slice(i + 1).find((l) => l.state !== "encerrado")?.priceCents ?? null}
              />
            </Reveal>
          </li>
        ))}
      </ul>
      <Reveal className="mt-8 flex flex-col items-center gap-3 text-center">
        {soldOut ? (
          <p className="font-display text-xl font-black uppercase text-pink">
            {availability?.salesClosed ? "Vendas online encerradas" : "Todos os ingressos foram vendidos"}
          </p>
        ) : (
          <>
            <ButtonLink href="/checkout" size="lg" className="w-full sm:w-auto">
              Comprar agora <ArrowGlyph />
            </ButtonLink>
            <p className="text-sm text-lilac">
              {salesOpen
                ? hasInfinitePay()
                  ? "PIX ou cartão • QR Code na hora"
                  : "Pagamento via PIX • QR Code na hora"
                : "Vendas abrem em breve"}
            </p>
          </>
        )}
      </Reveal>
    </>
  );
}

const STATE_LABEL: Record<LotState, string> = {
  vigente: "Vigente",
  esgotado: "Esgotado",
  "em-breve": "Em breve",
  encerrado: "Encerrado",
};

/** Período de venda do lote em texto curto ("Até 18/12", "De 19/12 a 25/12", "Só em 26/12"). */
function lotPeriod(lot: LotView): string | null {
  if (lot.startsAt && formatDayMonth(lot.startsAt) === formatDayMonth(EVENT.startsAt)) {
    return `No dia do show (${formatDayMonth(lot.startsAt)})`;
  }
  if (lot.startsAt && lot.endsAt) {
    const from = formatDayMonth(lot.startsAt);
    const to = formatLastDay(lot.endsAt);
    return from === to ? `Só em ${from}` : `De ${from} a ${to}`;
  }
  if (lot.startsAt) {
    const day = formatDayMonth(lot.startsAt);
    return day === formatDayMonth(EVENT.startsAt) ? `No dia do show (${day})` : `A partir de ${day}`;
  }
  if (lot.endsAt) return `Até ${formatLastDay(lot.endsAt)}`;
  return null;
}

function LotCard({ lot, live, nextPriceCents }: { lot: LotView; live: boolean; nextPriceCents: number | null }) {
  const active = lot.state === "vigente";
  const soldOut = lot.state === "esgotado" || lot.state === "encerrado";
  const lastOnes = active && live && isLastOnes(lot.remaining, lot.quantity);
  const period = lotPeriod(lot);

  return (
    <article
      className={cn(
        "ticket-notch relative isolate flex h-full flex-col overflow-hidden rounded-(--radius-card) p-6 sm:p-8",
        active ? "bg-gradient-to-br from-pink to-violet text-night shadow-pink" : "bg-grape/80 text-cream ring-1 ring-white/10",
        soldOut && "opacity-70",
      )}
    >
      {active && <Sparkle className="absolute right-6 top-16 size-8 animate-float text-cream/80" />}
      <div className="flex items-center justify-between gap-3">
        <h3 className={cn("font-display text-xl font-black uppercase", active ? "text-night" : "text-cream")}>
          {lot.name}
        </h3>
        <Tag tone={active ? "night" : soldOut ? "danger" : "glass"}>
          {active && <span aria-hidden className="size-1.5 rounded-full bg-success" />}
          {STATE_LABEL[lot.state]}
        </Tag>
      </div>

      <p className="mt-5 font-display font-black leading-none">
        <span className={cn("whitespace-nowrap text-6xl tracking-tight lg:text-7xl", soldOut && "line-through decoration-4")}>
          {formatBRLShort(lot.priceCents)}
        </span>
        <span className={cn("ml-2 text-sm font-bold", active ? "text-night/75" : "text-lilac")}>/ingresso</span>
      </p>

      {/* linha picotada do ingresso */}
      <div aria-hidden className={cn("my-5 border-t-2 border-dashed", active ? "border-night/25" : "border-white/15")} />

      <p className={cn("text-sm font-semibold", active ? "text-night/85" : "text-lilac")}>
        {lot.quantity ? `Quantidade limitada${period ? " · " + period.toLowerCase() : ""}` : period}
      </p>

      {active && live && ((lot.quantity != null && lot.quantity > 0) || (lot.endsAt && nextPriceCents !== null)) && (
        <p className="mt-3 inline-flex items-center gap-2 self-start rounded-full bg-night px-3.5 py-2 text-sm font-bold text-cream">
          <span aria-hidden className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-pink opacity-75" />
            <span className="relative inline-flex size-2 rounded-full bg-pink" />
          </span>
          {lot.quantity ? (lastOnes ? "Últimos ingressos!" : "Vai acabar rápido") : `Acaba em ${formatLastDay(lot.endsAt!)}`}
          {nextPriceCents !== null && <span className="font-semibold text-lilac">· depois {formatBRLShort(nextPriceCents)}</span>}
        </p>
      )}
      {lot.state === "em-breve" && (
        <p className="mt-3 text-sm text-cream/85">
          {lot.waitsForDate && lot.startsAt
            ? `Abre automaticamente em ${formatDayMonth(lot.startsAt)}.`
            : "Abre automaticamente quando o lote anterior esgotar."}
        </p>
      )}
      {lot.state === "esgotado" && <p className="mt-3 text-sm text-cream/85">Esse lote voou!</p>}
      {lot.state === "encerrado" && <p className="mt-3 text-sm text-cream/85">Prazo deste lote encerrado.</p>}
    </article>
  );
}

function LotsSkeleton() {
  return (
    <div role="status" aria-label="Carregando lotes" className="mt-10 grid gap-5 md:grid-cols-2">
      {EVENT.lots.map((l) => (
        <div key={l.id} className="h-72 animate-pulse rounded-(--radius-card) bg-grape/70 ring-1 ring-white/10" />
      ))}
    </div>
  );
}
