import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminShell, AdminSkeleton } from "@/components/admin/AdminShell";
import { Card, buttonClass, cn } from "@/components/ui/primitives";
import { CopyButton, PartnerActionButton, PaymentForm, QuotaForm } from "@/components/partners/admin-forms";
import { partnerInviteMessage, whatsappHref } from "@/components/partners/links";
import { SITE_URL } from "@/config/event";
import { requireAdmin } from "@/lib/auth";
import { getStore } from "@/lib/db";
import { formatBRL, formatDateTime, maskPhone } from "@/lib/format";

export const metadata: Metadata = {
  title: "Parceiro",
  robots: { index: false, follow: false },
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PartnerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<AdminSkeleton label="Carregando parceiro…" />}>
      <PartnerDetail params={params} />
    </Suspense>
  );
}

async function PartnerDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { operator } = await requireAdmin(`/admin/parceiros/${UUID_RE.test(id) ? id : ""}`);
  if (!UUID_RE.test(id)) notFound();
  const store = getStore();
  const summary = await store.getPartnerSummary(id);
  if (!summary) notFound();
  const [sales, payments] = await Promise.all([store.listPartnerSales(id), store.listPartnerPayments(id)]);
  const p = summary.partner;
  const reseller = p.kind === "revendedor";
  const accessUrl = `${SITE_URL}/revenda/${p.accessToken}`;

  return (
    <AdminShell operator={operator} active="parceiros">
      <Link href="/admin/parceiros" className="text-sm font-semibold text-pink-soft hover:underline">
        ← Revenda e cortesias
      </Link>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-pink">{reseller ? "Revendedor" : "Patrocinador"}</p>
          <h1 className="font-display text-2xl font-black uppercase tracking-tight sm:text-3xl">{p.name}</h1>
          {p.phone && <p className="text-sm text-lilac">{maskPhone(p.phone)}</p>}
        </div>
        <PartnerActionButton
          partnerId={p.id}
          body={{ action: "toggle", active: !p.active }}
          confirmText={p.active ? `Desativar ${p.name}? O link para de emitir ingressos (os já emitidos continuam valendo).` : undefined}
          variant={p.active ? "ghost" : "primary"}
        >
          {p.active ? "Desativar acesso" : "Reativar acesso"}
        </PartnerActionButton>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label={reseller ? "Ingressos vendidos" : "Cortesias emitidas"} value={`${summary.issued} / ${p.quota}`} />
        <Stat label="Já entraram" value={String(summary.checkedIn)} />
        {reseller && <Stat label="Vendido / repassado" value={`${formatBRL(summary.soldCents)}`} hint={`repassado ${formatBRL(summary.paidCents)}`} />}
        {reseller && <Stat label="Falta repassar" value={formatBRL(summary.owedCents)} accent={summary.owedCents > 0} />}
      </div>

      <Card className="mt-6">
        <h2 className="font-display text-lg font-bold uppercase">Link de acesso</h2>
        <p className="mt-1 text-sm text-lilac">
          Mande este link só para {p.name}. Quem tiver o link consegue emitir ingressos dentro da cota.
        </p>
        <p className="mt-3 break-all rounded-2xl bg-night/60 px-4 py-3 font-mono text-xs text-cream ring-1 ring-white/10">{accessUrl}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <CopyButton text={accessUrl} />
          <a
            href={whatsappHref(partnerInviteMessage(p.name, p.kind, accessUrl), p.phone)}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass("primary", "sm")}
          >
            Enviar no WhatsApp
          </a>
          <PartnerActionButton
            partnerId={p.id}
            body={{ action: "rotate" }}
            confirmText="Gerar um link novo? O link antigo para de funcionar na hora (os ingressos já emitidos continuam valendo)."
          >
            Gerar link novo
          </PartnerActionButton>
        </div>
        <div className="mt-5 border-t border-white/10 pt-4">
          <QuotaForm partnerId={p.id} quota={p.quota} />
        </div>
      </Card>

      {reseller && (
        <Card className="mt-6">
          <h2 className="font-display text-lg font-bold uppercase">Acerto (repasses)</h2>
          <p className="mb-4 mt-1 text-sm text-lilac">
            Registre cada vez que {p.name} entregar dinheiro. Para corrigir um lançamento, registre o valor negativo (ex.: -50).
          </p>
          <PaymentForm partnerId={p.id} />
          {payments.length > 0 && (
            <ul className="mt-4 divide-y divide-white/5 text-sm">
              {payments.map((pay) => (
                <li key={pay.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                  <span className={cn("font-bold tabular-nums", pay.amountCents < 0 ? "text-danger" : "text-success")}>
                    {formatBRL(pay.amountCents)}
                  </span>
                  <span className="text-lilac">
                    {pay.note || "—"} · {formatDateTime(pay.createdAt)} · {pay.createdBy}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <h2 className="mt-8 font-display text-lg font-bold uppercase tracking-tight">
        {reseller ? "Vendas" : "Cortesias"} ({sales.length})
      </h2>
      {sales.length === 0 ? (
        <p className="mt-3 text-sm text-lilac">Nenhuma ainda.</p>
      ) : (
        <ul className="mt-3 grid gap-2">
          {sales.map(({ order, tickets }) => {
            const cancelled = order.status === "cancelled";
            const used = tickets.filter((t) => t.status === "used").length;
            return (
              <li
                key={order.id}
                className={cn("rounded-2xl bg-grape/60 p-4 ring-1 ring-white/10", cancelled && "opacity-60")}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {order.buyer.name}
                      {order.buyer.phone && <span className="ml-2 text-xs text-lilac">{maskPhone(order.buyer.phone)}</span>}
                    </p>
                    <p className="text-xs text-lilac">
                      <Link href={`/pedido/${order.id}`} className="font-mono text-cream hover:text-pink">
                        {order.code}
                      </Link>{" "}
                      · {order.quantity} ingresso(s){reseller ? ` · ${formatBRL(order.totalCents)}` : ""} ·{" "}
                      {formatDateTime(order.createdAt)}
                      {used > 0 && <span className="text-success"> · {used} entrou</span>}
                    </p>
                  </div>
                  {cancelled ? (
                    <span className="rounded-full bg-danger/20 px-2.5 py-1 text-xs font-bold text-danger">Cancelada</span>
                  ) : (
                    <PartnerActionButton
                      partnerId={p.id}
                      body={{ action: "cancel_sale", orderId: order.id }}
                      confirmText={`Cancelar a venda ${order.code} (${order.buyer.name})? Os QR Codes deixam de valer e a cota volta para o parceiro.`}
                    >
                      Cancelar
                    </PartnerActionButton>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </AdminShell>
  );
}

function Stat({ label, value, hint, accent }: { label: string; value: string; hint?: string; accent?: boolean }) {
  return (
    <div className="rounded-(--radius-card) bg-grape/70 p-4 ring-1 ring-white/10 sm:p-5">
      <p className="text-sm font-bold text-lilac">{label}</p>
      <p className={cn("mt-1 font-display text-xl font-black tabular-nums sm:text-2xl", accent && "text-pink")}>{value}</p>
      {hint && <p className="mt-1 text-xs text-lilac/80">{hint}</p>}
    </div>
  );
}
