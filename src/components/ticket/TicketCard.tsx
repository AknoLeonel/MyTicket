import Link from "next/link";
import { lineupText } from "@/components/landing/content";
import type { ReactNode } from "react";
import { EVENT } from "@/config/event";
import { formatBRL, formatDateLong, formatDateShort, formatDateTime, formatTime, capitalizeFirst } from "@/lib/format";
import type { Ticket } from "@/lib/types";
import { cn, Sparkle, Squiggle } from "@/components/ui/primitives";

/**
 * Ingresso visual. Server-safe (sem hooks).
 *  - variant="full": ingresso completo com QR (página /ingresso e impressão).
 *  - variant="compact": linha clicável para listas (página do pedido).
 * Estilos `print:` deixam o ingresso branco e limpo ao imprimir/salvar PDF.
 */
export function TicketCard({
  ticket,
  qrDataUrl,
  variant = "full",
  href,
  index,
  className,
}: {
  ticket: Ticket;
  qrDataUrl?: string;
  variant?: "full" | "compact";
  href?: string;
  /** Posição no pedido (1-based), exibido como "Ingresso 2". */
  index?: number;
  className?: string;
}) {
  if (variant === "compact") return <CompactTicket ticket={ticket} href={href} index={index} className={className} />;

  const used = ticket.status === "used";
  const cancelled = ticket.status === "cancelled";

  return (
    <article
      aria-label={`Ingresso ${ticket.code} — ${EVENT.name}`}
      className={cn(
        "relative mx-auto w-full max-w-sm break-inside-avoid drop-shadow-[0_30px_40px_rgb(0_0_0/0.35)] print:max-w-[90mm] print:drop-shadow-none",
        className,
      )}
    >
      {/* Parte superior: arte do evento */}
      <div className="relative overflow-hidden rounded-t-(--radius-card) bg-violet px-6 pb-6 pt-5 text-cream print:rounded-t-xl print:border print:border-b-0 print:border-black print:bg-white print:text-black">
        <div aria-hidden className="absolute -right-12 -top-16 size-48 rounded-full bg-pink/70 blur-2xl print:hidden" />
        <Squiggle className="absolute -bottom-1 -left-8 w-48 text-white/25 print:hidden" strokeWidth={6} />
        <Sparkle className="absolute right-5 top-5 size-5 text-cream print:hidden" />

        <p className="relative text-[11px] font-bold uppercase tracking-[0.2em] text-lilac print:text-black">
          MyTicket · {index ? `Ingresso ${index}` : "Ingresso"}
        </p>
        <h2 className="relative mt-2 font-display text-3xl font-black uppercase leading-none tracking-tight">
          {EVENT.name}
          <span className="ml-1.5 font-script text-3xl font-normal normal-case text-pink-soft print:text-black">
            {EVENT.edition}
          </span>
        </h2>
        <p className="relative mt-1 text-sm text-lilac print:text-black">{lineupText}</p>

        <dl className="relative mt-5 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <Info label="Comprador" className="col-span-2">
            <span className="font-display text-base font-bold">{ticket.holderName}</span>
          </Info>
          <Info label="Data">
            {capitalizeFirst(formatDateShort(EVENT.startsAt))}
          </Info>
          <Info label="Horário">
            Portões {formatTime(EVENT.doorsOpenAt)}
          </Info>
          <Info label="Lote">{ticket.lotName}</Info>
          <Info label="Valor">{formatBRL(ticket.priceCents)}</Info>
          <Info label="Local" className="col-span-2">
            {EVENT.venue.name} · {EVENT.venue.city}/{EVENT.venue.state}
          </Info>
        </dl>
      </div>

      {/* Picote: recorte nas laterais + linha tracejada */}
      <div className="ticket-notch relative h-7 bg-cream print:hidden" aria-hidden>
        <div className="absolute inset-x-6 top-1/2 border-t-2 border-dashed border-grape/25" />
      </div>

      {/* Parte inferior: QR */}
      <div className="relative rounded-b-(--radius-card) bg-cream px-6 pb-6 pt-1 text-night print:rounded-b-xl print:border print:border-t-2 print:border-dashed print:border-black print:pt-4">
        <div className="relative mx-auto aspect-square w-full max-w-[260px]">
          {qrDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- data URL gerada no servidor
            <img
              src={qrDataUrl}
              alt={`QR Code do ingresso ${ticket.code}`}
              width={512}
              height={512}
              className={cn("size-full rounded-xl [image-rendering:pixelated]", (used || cancelled) && "opacity-20")}
            />
          ) : (
            <div className="grid size-full place-items-center rounded-xl bg-night/5 text-sm text-night/60">QR indisponível</div>
          )}
          {used || cancelled ? (
            <div className="absolute inset-0 grid place-items-center">
              <div
                className={cn(
                  "-rotate-12 rounded-2xl border-4 px-4 py-2 text-center font-display font-black uppercase",
                  used ? "border-plum text-plum" : "border-danger text-danger",
                )}
              >
                {used ? "Utilizado" : "Cancelado"}
                {used && ticket.checkedInAt ? (
                  <span className="block text-[11px] font-bold normal-case tracking-normal">
                    em {formatDateTime(ticket.checkedInAt)}
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
        <p className="mt-3 text-center font-mono text-lg font-bold tracking-[0.25em]">{ticket.code}</p>
        <p className="mt-1 text-center text-xs text-night/60">
          {capitalizeFirst(formatDateLong(EVENT.startsAt))} · show {formatTime(EVENT.startsAt)}
        </p>
        <p className="mt-3 text-center text-xs leading-snug text-night/75">
          Apresente este QR Code na portaria. Vale uma única entrada: não poste nem compartilhe.
        </p>
      </div>
    </article>
  );
}

function Info({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <dt className="text-[10px] font-bold uppercase tracking-wider text-lilac/80 print:text-black/60">{label}</dt>
      <dd className="mt-0.5 leading-tight">{children}</dd>
    </div>
  );
}

function CompactTicket({
  ticket,
  href,
  index,
  className,
}: {
  ticket: Ticket;
  href?: string;
  index?: number;
  className?: string;
}) {
  const body = (
    <>
      <div className="grid size-14 shrink-0 place-items-center rounded-2xl bg-pink font-display text-lg font-black text-night">
        {index ?? "★"}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-display text-sm font-bold uppercase">{ticket.holderName}</p>
        <p className="mt-0.5 text-xs text-lilac">
          {ticket.lotName} · {formatBRL(ticket.priceCents)}
        </p>
        <p className="mt-1 font-mono text-xs tracking-[0.2em] text-pink-soft">{ticket.code}</p>
      </div>
      {ticket.status !== "valid" ? (
        <span className="rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-bold uppercase">
          {ticket.status === "used" ? "Utilizado" : "Cancelado"}
        </span>
      ) : href ? (
        <span aria-hidden className="text-xl text-pink transition-transform group-hover:translate-x-1">
          →
        </span>
      ) : null}
    </>
  );
  const cls = cn(
    "group relative flex items-center gap-4 rounded-3xl bg-grape/80 p-3 pr-5 ring-1 ring-white/10 transition-[background-color,transform] active:scale-[0.99]",
    href && "hover:bg-plum/70",
    className,
  );
  return href ? (
    <Link href={href} className={cls} aria-label={`Ver ingresso ${ticket.code} de ${ticket.holderName}`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
