import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdminShell, AdminSkeleton } from "@/components/admin/AdminShell";
import { Card, cn } from "@/components/ui/primitives";
import { CreatePartnerForm } from "@/components/partners/admin-forms";
import { requireAdmin } from "@/lib/auth";
import { getStore } from "@/lib/db";
import { formatBRL } from "@/lib/format";
import type { PartnerSummary } from "@/lib/types";

export const metadata: Metadata = {
  title: "Revenda e cortesias",
  robots: { index: false, follow: false },
};

export default function PartnersPage() {
  return (
    <Suspense fallback={<AdminSkeleton label="Carregando parceiros…" />}>
      <Partners />
    </Suspense>
  );
}

async function Partners() {
  const { operator } = await requireAdmin("/admin/parceiros");
  const all = await getStore().listPartnerSummaries();
  const resellers = all.filter((s) => s.partner.kind === "revendedor");
  const sponsors = all.filter((s) => s.partner.kind === "patrocinador");
  const sum = (list: PartnerSummary[], k: "issued" | "soldCents" | "paidCents" | "owedCents") =>
    list.reduce((acc, s) => acc + s[k], 0);

  return (
    <AdminShell operator={operator} active="parceiros">
      <h1 className="font-display text-2xl font-black uppercase tracking-tight sm:text-3xl">Revenda e cortesias</h1>
      <p className="mt-1 max-w-2xl text-sm text-lilac">
        Cada parceiro recebe um link próprio. O revendedor abre no celular, registra cada venda em dinheiro e o
        ingresso com QR sai na hora. Esses ingressos não contam nos lotes nem na lotação do site.
      </p>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Vendidos por revendedores" value={String(sum(resellers, "issued"))} />
        <Stat label="Valor vendido" value={formatBRL(sum(resellers, "soldCents"))} />
        <Stat label="Já repassado" value={formatBRL(sum(resellers, "paidCents"))} />
        <Stat label="Falta repassar" value={formatBRL(sum(resellers, "owedCents"))} accent />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <div className="grid content-start gap-6">
          <PartnerList title="Revendedores" list={resellers} empty="Nenhum revendedor cadastrado." />
          <PartnerList
            title={`Patrocinadores · ${sum(sponsors, "issued")} cortesia(s) emitida(s)`}
            list={sponsors}
            empty="Nenhum patrocinador cadastrado."
          />
        </div>
        <Card className="h-fit">
          <h2 className="mb-4 font-display text-lg font-bold uppercase">Cadastrar</h2>
          <CreatePartnerForm />
        </Card>
      </div>
    </AdminShell>
  );
}

function PartnerList({ title, list, empty }: { title: string; list: PartnerSummary[]; empty: string }) {
  return (
    <section>
      <h2 className="font-display text-lg font-bold uppercase tracking-tight">{title}</h2>
      {list.length === 0 ? (
        <p className="mt-3 text-sm text-lilac">{empty}</p>
      ) : (
        <ul className="mt-3 grid gap-3">
          {list.map((s) => {
            const pct = s.partner.quota > 0 ? Math.min(100, Math.round((s.issued / s.partner.quota) * 100)) : 0;
            const reseller = s.partner.kind === "revendedor";
            return (
              <li key={s.partner.id}>
                <Link
                  href={`/admin/parceiros/${s.partner.id}`}
                  className={cn(
                    "block rounded-(--radius-card) bg-grape/70 p-4 ring-1 ring-white/10 transition-colors hover:bg-plum/60",
                    !s.partner.active && "opacity-60",
                  )}
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="truncate font-display font-bold">
                      {s.partner.name}
                      {!s.partner.active && <span className="ml-2 text-xs text-danger">(desativado)</span>}
                    </p>
                    <p className="shrink-0 text-sm tabular-nums text-lilac">
                      {s.issued} / {s.partner.quota}
                    </p>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-night/70">
                    <div className="h-full rounded-full bg-pink" style={{ width: `${pct}%` }} />
                  </div>
                  {reseller && (
                    <p className="mt-2 text-xs text-lilac">
                      Vendido <strong className="text-cream">{formatBRL(s.soldCents)}</strong> · repassado{" "}
                      {formatBRL(s.paidCents)} ·{" "}
                      <strong className={s.owedCents > 0 ? "text-pink" : "text-success"}>
                        falta {formatBRL(Math.max(0, s.owedCents))}
                      </strong>
                    </p>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-(--radius-card) bg-grape/70 p-4 ring-1 ring-white/10 sm:p-5">
      <p className="text-sm font-bold text-lilac">{label}</p>
      <p className={cn("mt-1 font-display text-xl font-black tabular-nums sm:text-2xl", accent && "text-pink")}>{value}</p>
    </div>
  );
}
