import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { EVENT, SITE_URL } from "@/config/event";
import { getStore } from "@/lib/db";
import { formatBRL, formatDateTime, formatLastDay } from "@/lib/format";
import { MAX_PER_OFFLINE_SALE, PARTNER_TOKEN_RE, resellerLot } from "@/lib/partners";
import type { Order, Ticket } from "@/lib/types";
import { Card, Logo, Sparkle, Squiggle, cn } from "@/components/ui/primitives";
import { SaleForm } from "@/components/partners/SaleForm";
import { ticketMessage, whatsappHref } from "@/components/partners/links";

export const metadata: Metadata = {
  title: "Área do parceiro",
  // O link é a própria senha do parceiro: nunca indexar nem vazar no Referer.
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

export default function PartnerPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-night">
      <header className="border-b border-white/10 bg-night/85">
        <div className="mx-auto flex w-full max-w-xl items-center justify-between gap-3 px-4 py-3">
          <Logo className="text-base" />
          <span className="text-xs font-bold uppercase tracking-wider text-lilac">
            {EVENT.name} {EVENT.edition}
          </span>
        </div>
      </header>
      <main className="relative mx-auto w-full max-w-xl flex-1 px-4 py-6">
        <Squiggle className="pointer-events-none absolute -right-24 top-4 w-72 text-white/5" strokeWidth={8} />
        <Suspense fallback={<div className="h-96 animate-pulse rounded-(--radius-card) bg-white/5" aria-busy="true" />}>
          <PartnerContent params={params} />
        </Suspense>
      </main>
    </div>
  );
}

async function PartnerContent({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!PARTNER_TOKEN_RE.test(token)) notFound();
  await connection();
  const store = getStore();
  const partner = await store.getPartnerByToken(token);
  if (!partner) notFound();
  const [summary, sales] = await Promise.all([
    store.getPartnerSummary(partner.id),
    store.listPartnerSales(partner.id, { limit: 50 }),
  ]);
  if (!summary) notFound();

  const cortesia = partner.kind === "patrocinador";
  const lot = cortesia ? null : resellerLot();
  const remaining = Math.max(0, partner.quota - summary.issued);
  const pct = partner.quota > 0 ? Math.min(100, Math.round((summary.issued / partner.quota) * 100)) : 0;
  const closed = !cortesia && !lot;

  return (
    <div className="relative grid gap-5">
      <div>
        <p className="font-script text-2xl text-pink-soft">{cortesia ? "patrocinador" : "revendedor"}</p>
        <h1 className="font-display text-2xl font-black uppercase leading-tight tracking-tight">{partner.name}</h1>
      </div>

      <Card className="relative overflow-hidden">
        <Sparkle className="absolute right-4 top-4 size-5 text-pink/60" />
        <p className="text-sm font-bold text-lilac">{cortesia ? "Cortesias disponíveis" : "Ingressos disponíveis"}</p>
        <p className="mt-1 font-display text-4xl font-black tabular-nums">
          {remaining}
          <span className="text-xl text-lilac/70"> de {partner.quota}</span>
        </p>
        <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-night/70 ring-1 ring-white/10">
          <div className="h-full rounded-full bg-pink" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-2 text-xs text-lilac">
          {summary.issued} emitido(s) · {summary.checkedIn} já entraram
        </p>
        {!cortesia && (
          <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-white/10 pt-4 text-center">
            <Money label="Vendido" cents={summary.soldCents} />
            <Money label="Repassado" cents={summary.paidCents} />
            <Money label="A repassar" cents={summary.owedCents} highlight />
          </dl>
        )}
      </Card>

      {!partner.active ? (
        <p className="rounded-(--radius-card) bg-danger/15 p-5 text-sm font-semibold text-danger ring-1 ring-danger/30">
          Seu acesso está desativado. Fale com a organização.
        </p>
      ) : closed ? (
        <p className="rounded-(--radius-card) bg-warning/10 p-5 text-sm font-semibold text-warning ring-1 ring-warning/30">
          As vendas estão encerradas.
        </p>
      ) : (
        <Card>
          <h2 className="font-display text-lg font-bold uppercase">{cortesia ? "Emitir cortesia" : "Nova venda"}</h2>
          {lot && (
            <p className="mb-4 mt-1 text-sm text-lilac">
              Preço agora: <strong className="text-cream">{formatBRL(lot.priceCents)}</strong> ({lot.name})
              {lot.endsAt ? ` · até ${formatLastDay(lot.endsAt)}` : ""}. O preço segue a tabela do site.
            </p>
          )}
          {cortesia && <p className="mb-4 mt-1 text-sm text-lilac">Cada cortesia é um ingresso com QR Code próprio.</p>}
          <SaleForm
            token={token}
            unitPriceCents={lot?.priceCents ?? 0}
            remaining={remaining}
            maxPerSale={MAX_PER_OFFLINE_SALE}
            cortesia={cortesia}
          />
        </Card>
      )}

      <section aria-labelledby="sales-title" className="grid gap-3">
        <h2 id="sales-title" className="font-display text-base font-bold uppercase">
          {cortesia ? "Cortesias emitidas" : "Suas vendas"}
        </h2>
        {sales.length === 0 ? (
          <p className="text-sm text-lilac">Nenhuma ainda.</p>
        ) : (
          <ul className="grid gap-2">
            {sales.map(({ order, tickets }) => (
              <li key={order.id}>
                <SaleRow order={order} tickets={tickets} cortesia={cortesia} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-center text-xs text-lilac/70">
        Não compartilhe este link: quem tiver ele consegue emitir ingressos no seu nome.
      </p>
    </div>
  );
}

function Money({ label, cents, highlight }: { label: string; cents: number; highlight?: boolean }) {
  return (
    <div>
      <dt className="text-[11px] font-bold uppercase tracking-wider text-lilac">{label}</dt>
      <dd className={cn("mt-0.5 font-display text-sm font-black tabular-nums sm:text-base", highlight && "text-pink")}>
        {formatBRL(cents)}
      </dd>
    </div>
  );
}

function SaleRow({ order, tickets, cortesia }: { order: Order; tickets: Ticket[]; cortesia: boolean }) {
  const cancelled = order.status === "cancelled";
  const used = tickets.filter((t) => t.status === "used").length;
  const url = `${SITE_URL}/pedido/${order.id}`;
  return (
    <article className={cn("rounded-2xl bg-grape/60 p-4 ring-1 ring-white/10", cancelled && "opacity-60")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold">{order.buyer.name}</p>
          <p className="text-xs text-lilac">
            {order.quantity} ingresso(s){cortesia ? "" : ` · ${formatBRL(order.totalCents)}`} · {formatDateTime(order.createdAt)}
          </p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full px-2.5 py-1 text-xs font-bold",
            cancelled ? "bg-danger/20 text-danger" : used > 0 ? "bg-success/20 text-success" : "bg-violet/25 text-lilac",
          )}
        >
          {cancelled ? "Cancelada" : used > 0 ? `${used} entrou` : order.code}
        </span>
      </div>
      {!cancelled && (
        <div className="mt-3 flex gap-2">
          <a
            href={whatsappHref(ticketMessage(url, order.quantity), order.buyer.phone)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 flex-1 items-center justify-center rounded-full bg-pink px-3 text-xs font-bold text-night"
          >
            WhatsApp
          </a>
          <a
            href={`/pedido/${order.id}`}
            target="_blank"
            rel="noopener"
            className="inline-flex h-10 flex-1 items-center justify-center rounded-full px-3 text-xs font-bold text-cream ring-1 ring-white/15"
          >
            Ver QR Code
          </a>
        </div>
      )}
    </article>
  );
}
