import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdminShell, AdminSkeleton } from "@/components/admin/AdminShell";
import { AutoRefresh } from "@/components/admin/AutoRefresh";
import { ButtonLink, Card, Sparkle, buttonClass, cn } from "@/components/ui/primitives";
import { EVENT } from "@/config/event";
import { requireAdmin } from "@/lib/auth";
import { getStore } from "@/lib/db";
import { formatBRL, formatDateLong, formatLastDay } from "@/lib/format";

export const metadata: Metadata = {
  title: "Painel",
  robots: { index: false, follow: false },
};

export default function AdminDashboardPage() {
  return (
    <Suspense fallback={<AdminSkeleton />}>
      <Dashboard />
    </Suspense>
  );
}

function pct(part: number, total: number) {
  return total > 0 ? Math.min(100, Math.round((part / total) * 100)) : 0;
}

async function Dashboard() {
  const { operator } = await requireAdmin("/admin");
  const stats = await getStore().getStats();
  const { availability: a } = stats;
  const soldPct = pct(a.sold, a.capacity);
  const reservedPct = pct(a.reserved, a.capacity);
  const checkPct = pct(stats.checkedIn, a.sold);

  return (
    <AdminShell operator={operator} active="dashboard">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-pink">
            {EVENT.name} {EVENT.edition}
          </p>
          <h1 className="font-display text-2xl font-black uppercase tracking-tight sm:text-3xl">Visão geral</h1>
          <p className="mt-1 text-sm text-lilac first-letter:uppercase">{formatDateLong(EVENT.startsAt)}</p>
        </div>
        <AutoRefresh intervalMs={15_000} />
      </div>

      {/* Ações principais — grandes para uso no celular */}
      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <ButtonLink href="/admin/scanner" size="lg" className="h-16 w-full text-base">
          <QrIcon /> Abrir leitor de QR
        </ButtonLink>
        <ButtonLink href="/admin/pedidos" variant="violet" size="lg" className="h-16 w-full">
          Pedidos
        </ButtonLink>
        {/* <a> simples: download de arquivo não deve passar pelo roteador do cliente */}
        <a href="/api/admin/export" className={buttonClass("ghost", "lg", "h-16 w-full")} download>
          Exportar CSV
        </a>
      </div>

      {/* Vendidos / capacidade */}
      <Card className="relative mt-6 overflow-hidden">
        <Sparkle className="absolute top-4 right-4 size-6 text-pink/60" />
        <p className="text-sm font-bold text-lilac">Ingressos vendidos</p>
        <p className="mt-1 font-display text-4xl font-black tabular-nums sm:text-5xl">
          {a.sold}
          <span className="text-xl text-lilac/70 sm:text-2xl"> / {a.capacity}</span>
        </p>
        <div
          className="mt-4 flex h-4 w-full overflow-hidden rounded-full bg-night/70 ring-1 ring-white/10"
          role="progressbar"
          aria-label="Ingressos vendidos"
          aria-valuemin={0}
          aria-valuemax={a.capacity}
          aria-valuenow={a.sold}
        >
          <div className="h-full bg-pink" style={{ width: `${soldPct}%` }} />
          <div className="h-full bg-pink/35" style={{ width: `${reservedPct}%` }} />
        </div>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-lilac">
          <span>
            <Dot className="bg-pink" /> {soldPct}% vendido
          </span>
          <span>
            <Dot className="bg-pink/35" /> {a.reserved} reservado(s) aguardando PIX
          </span>
          <span>
            <Dot className="bg-night ring-1 ring-white/20" /> {a.remaining} disponível(is)
          </span>
        </div>
        <p className="mt-3 text-sm">
          {a.soldOut ? (
            <strong className="text-warning">{a.salesClosed ? "Vendas encerradas" : "Esgotado"}</strong>
          ) : a.currentLot ? (
            <>
              Lote atual: <strong>{a.currentLot.name}</strong> · {formatBRL(a.currentLot.priceCents)} ·{" "}
              {a.currentLot.limited
                ? `${a.currentLot.remainingInLot} restante(s) no lote`
                : a.currentLot.endsAt
                  ? `vende até ${formatLastDay(a.currentLot.endsAt)}`
                  : "sem limite próprio"}
            </>
          ) : null}
        </p>
      </Card>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Receita total" value={formatBRL(stats.revenueCents)} hint={`${stats.paidOrders} pedido(s) pago(s)`} />
        <Stat
          label="Pedidos pendentes"
          value={String(stats.pendingOrders)}
          hint="Aguardando pagamento PIX"
          href="/admin/pedidos?status=pending"
        />
        <Stat
          label="Check-ins feitos"
          value={String(stats.checkedIn)}
          hint={`${checkPct}% dos vendidos já entraram`}
          accent
        />
        <Stat label="Ainda não entraram" value={String(Math.max(0, a.sold - stats.checkedIn))} hint="Ingressos pagos válidos" />
      </div>

      {/* Fora do site: revendedores (dinheiro) e patrocinadores (cortesias) */}
      <div className="mt-8 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-lg font-bold uppercase tracking-tight">Revenda e cortesias</h2>
        <Link href="/admin/parceiros" className="text-sm font-semibold text-pink-soft hover:underline">
          Gerenciar →
        </Link>
      </div>
      <p className="mt-1 text-xs text-lilac">Não entram na lotação nem na receita do site acima.</p>
      <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Vendidos por revendedores"
          value={String(stats.offline.revendaTickets)}
          hint={`${formatBRL(stats.offline.revendaCents)} em dinheiro`}
          href="/admin/parceiros"
        />
        <Stat
          label="Falta repassar"
          value={formatBRL(Math.max(0, stats.offline.revendaCents - stats.offline.receivedCents))}
          hint={`${formatBRL(stats.offline.receivedCents)} já recebido`}
        />
        <Stat label="Cortesias" value={String(stats.offline.cortesiaTickets)} hint="Patrocinadores" />
        <Stat
          label="Entradas na portaria"
          value={String(stats.checkedIn + stats.offline.checkedIn)}
          hint={`${stats.checkedIn} do site · ${stats.offline.checkedIn} revenda/cortesia`}
          accent
        />
      </div>

      {/* Por lote */}
      <h2 className="mt-8 font-display text-lg font-bold uppercase tracking-tight">Por lote</h2>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        {stats.byLot.map((lot) => {
          const cfg = EVENT.lots.find((l) => l.id === lot.lotId);
          const capacity = cfg?.quantity ?? 0;
          const p = pct(lot.sold, capacity);
          return (
            <Card key={lot.lotId} className="p-5">
              <div className="flex items-baseline justify-between gap-2">
                <p className="font-display font-bold">{lot.lotName}</p>
                {cfg && <p className="text-sm text-lilac">{formatBRL(cfg.priceCents)}</p>}
              </div>
              <p className="mt-2 font-display text-2xl font-black tabular-nums">
                {lot.sold}
                {capacity > 0 && <span className="text-base text-lilac/70"> / {capacity}</span>}
              </p>
              {capacity > 0 && (
                <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-night/70">
                  <div className="h-full rounded-full bg-violet-soft" style={{ width: `${p}%` }} />
                </div>
              )}
              <p className="mt-3 text-sm text-lilac">
                Receita: <strong className="text-cream">{formatBRL(lot.revenueCents)}</strong>
              </p>
            </Card>
          );
        })}
      </div>
    </AdminShell>
  );
}

function Stat({
  label,
  value,
  hint,
  href,
  accent,
}: {
  label: string;
  value: string;
  hint?: string;
  href?: string;
  accent?: boolean;
}) {
  const body = (
    <>
      <p className="text-sm font-bold text-lilac">{label}</p>
      <p className={cn("mt-1 font-display text-3xl font-black tabular-nums", accent && "text-success")}>{value}</p>
      {hint && <p className="mt-1 text-xs text-lilac/80">{hint}</p>}
    </>
  );
  const cls = "block rounded-(--radius-card) bg-grape/70 p-5 ring-1 ring-white/10";
  return href ? (
    <Link href={href} className={cn(cls, "transition-colors hover:bg-plum/60")}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function Dot({ className }: { className?: string }) {
  return <span aria-hidden className={cn("mr-1 inline-block size-2.5 rounded-full align-middle", className)} />;
}

function QrIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" aria-hidden fill="none" stroke="currentColor" strokeWidth={2.2}>
      <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" strokeLinecap="round" />
      <path d="M8 12h8" strokeLinecap="round" />
    </svg>
  );
}
