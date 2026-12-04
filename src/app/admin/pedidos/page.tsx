import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { AdminShell, AdminSkeleton } from "@/components/admin/AdminShell";
import { AutoRefresh } from "@/components/admin/AutoRefresh";
import { buttonClass, cn } from "@/components/ui/primitives";
import { requireAdmin } from "@/lib/auth";
import { getStore } from "@/lib/db";
import { formatBRL, formatDateTime, maskPhone, onlyDigits, redactCpf } from "@/lib/format";
import type { Order, OrderStatus, Ticket, TicketStatus } from "@/lib/types";

export const metadata: Metadata = {
  title: "Pedidos",
  robots: { index: false, follow: false },
};

const PAGE_SIZE = 20;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const ORDER_STATUS: Record<OrderStatus, { label: string; cls: string }> = {
  paid: { label: "Pago", cls: "bg-success/15 text-success ring-success/30" },
  pending: { label: "Aguardando PIX", cls: "bg-warning/15 text-warning ring-warning/30" },
  expired: { label: "Expirado", cls: "bg-white/5 text-lilac ring-white/15" },
  cancelled: { label: "Cancelado", cls: "bg-danger/15 text-danger ring-danger/30" },
};

const TICKET_STATUS: Record<TicketStatus, { label: string; cls: string }> = {
  valid: { label: "Válido", cls: "bg-violet/25 text-lilac" },
  used: { label: "Entrou", cls: "bg-success/20 text-success" },
  cancelled: { label: "Cancelado", cls: "bg-danger/20 text-danger" },
};

const FILTERS: { value: OrderStatus | ""; label: string }[] = [
  { value: "", label: "Todos" },
  { value: "paid", label: "Pagos" },
  { value: "pending", label: "Pendentes" },
  { value: "expired", label: "Expirados" },
  { value: "cancelled", label: "Cancelados" },
];

function first(v: string | string[] | undefined) {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

export default function AdminOrdersPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<AdminSkeleton label="Carregando pedidos…" />}>
      <Orders searchParams={searchParams} />
    </Suspense>
  );
}

async function Orders({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const q = first(sp.q).trim().slice(0, 100);
  const statusRaw = first(sp.status);
  const status = (statusRaw in ORDER_STATUS ? statusRaw : "") as OrderStatus | "";
  const page = Math.max(1, Number.parseInt(first(sp.page), 10) || 1);

  const qs = new URLSearchParams();
  if (q) qs.set("q", q);
  if (status) qs.set("status", status);
  if (page > 1) qs.set("page", String(page));
  const { operator } = await requireAdmin(`/admin/pedidos${qs.size ? `?${qs}` : ""}`);

  // CPF digitado com máscara ("123.456.789-00") → só dígitos para a busca.
  const search = q && /^[\d.\-\s]+$/.test(q) ? onlyDigits(q) : q;

  const store = getStore();
  const { orders, total } = await store.listOrders({
    status: status || undefined,
    search: search || undefined,
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });
  const ticketsByOrder = new Map<string, Ticket[]>(
    await Promise.all(orders.map(async (o) => [o.id, await store.getTicketsByOrder(o.id)] as const)),
  );
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const href = (patch: Record<string, string | number | null>) => {
    const p = new URLSearchParams();
    const merged = { q, status, page: page as number | string, ...patch };
    for (const [k, v] of Object.entries(merged)) {
      if (v !== null && v !== "" && !(k === "page" && Number(v) <= 1)) p.set(k, String(v));
    }
    return `/admin/pedidos${p.size ? `?${p}` : ""}`;
  };

  return (
    <AdminShell operator={operator} active="pedidos">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-black uppercase tracking-tight sm:text-3xl">Pedidos</h1>
          <p className="mt-1 text-sm text-lilac">
            {total} pedido(s){status && ` · ${ORDER_STATUS[status].label.toLowerCase()}`}
            {q && ` · busca “${q}”`}
          </p>
        </div>
        <AutoRefresh intervalMs={30_000} />
      </div>

      <Form action="/admin/pedidos" className="mt-5 flex gap-2" role="search">
        {status && <input type="hidden" name="status" value={status} />}
        <label htmlFor="q" className="sr-only">
          Buscar por nome, e-mail, código ou CPF
        </label>
        <input
          id="q"
          name="q"
          type="search"
          defaultValue={q}
          placeholder="Nome, e-mail, código ou CPF"
          enterKeyHint="search"
          className="h-12 min-w-0 flex-1 rounded-full bg-grape/70 px-5 text-base text-cream ring-1 ring-white/15 placeholder:text-lilac/50 focus:outline-none focus:ring-2 focus:ring-pink"
        />
        <button type="submit" className={buttonClass("primary", "md", "shrink-0")}>
          Buscar
        </button>
      </Form>

      <nav aria-label="Filtrar por status" className="mt-3 -mx-4 overflow-x-auto px-4">
        <ul className="flex gap-2">
          {FILTERS.map((f) => (
            <li key={f.value || "all"}>
              <Link
                href={href({ status: f.value, page: null })}
                aria-current={status === f.value ? "true" : undefined}
                className={cn(
                  "inline-flex h-11 items-center rounded-full px-4 text-sm font-bold whitespace-nowrap ring-1 transition-colors",
                  status === f.value ? "bg-cream text-grape ring-cream" : "text-lilac ring-white/15 hover:bg-white/10",
                )}
              >
                {f.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {orders.length === 0 ? (
        <div className="mt-8 rounded-(--radius-card) bg-grape/50 p-8 text-center text-lilac ring-1 ring-white/10">
          Nenhum pedido encontrado.
        </div>
      ) : (
        <>
          {/* Celular: cards */}
          <ul className="mt-5 space-y-3 md:hidden">
            {orders.map((o) => (
              <li key={o.id}>
                <OrderCard order={o} tickets={ticketsByOrder.get(o.id) ?? []} />
              </li>
            ))}
          </ul>

          {/* Desktop: tabela */}
          <div className="mt-6 hidden overflow-x-auto rounded-(--radius-card) ring-1 ring-white/10 md:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-grape/80 text-xs uppercase tracking-wider text-lilac">
                <tr>
                  <th scope="col" className="px-4 py-3">Pedido</th>
                  <th scope="col" className="px-4 py-3">Comprador</th>
                  <th scope="col" className="px-4 py-3">Qtd / total</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                  <th scope="col" className="px-4 py-3">Ingressos</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {orders.map((o) => (
                  <tr key={o.id} className="bg-grape/30 align-top hover:bg-grape/60">
                    <td className="px-4 py-3">
                      <Link href={`/pedido/${o.id}`} className="font-mono font-bold text-cream hover:text-pink">
                        {o.code}
                      </Link>
                      <div className="mt-1 text-xs text-lilac">{formatDateTime(o.createdAt)}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold">{o.buyer.name}</div>
                      <div className="text-xs text-lilac">{o.buyer.email}</div>
                      <div className="text-xs text-lilac">
                        {maskPhone(o.buyer.phone)} · CPF {redactCpf(o.buyer.cpf)}
                      </div>
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {o.quantity} {o.quantity === 1 ? "ingresso" : "ingressos"} · <strong>{formatBRL(o.totalCents)}</strong>
                      <div className="text-xs text-lilac">{o.lines.map((l) => `${l.quantity}× ${l.lotName}`).join(" + ")}</div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={o.status} channel={o.channel} />
                      {o.paidAt && <div className="mt-1 text-xs text-lilac">{formatDateTime(o.paidAt)}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <TicketList tickets={ticketsByOrder.get(o.id) ?? []} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {pages > 1 && (
        <nav aria-label="Paginação" className="mt-6 flex items-center justify-between gap-3">
          {page > 1 ? (
            <Link href={href({ page: page - 1 })} className={buttonClass("ghost", "md")}>
              ← Anterior
            </Link>
          ) : (
            <span />
          )}
          <span className="text-sm text-lilac tabular-nums">
            Página {page} de {pages}
          </span>
          {page < pages ? (
            <Link href={href({ page: page + 1 })} className={buttonClass("ghost", "md")}>
              Próxima →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </AdminShell>
  );
}

function StatusBadge({ status, channel }: { status: OrderStatus; channel: Order["channel"] }) {
  const s = ORDER_STATUS[status];
  const label = status === "paid" && channel === "revenda" ? "Revendedor" : status === "paid" && channel === "cortesia" ? "Cortesia" : s.label;
  return (
    <span className={cn("inline-flex rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap ring-1", s.cls)}>{label}</span>
  );
}

function TicketList({ tickets }: { tickets: Ticket[] }) {
  if (tickets.length === 0) return <span className="text-xs text-lilac/70">—</span>;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {tickets.map((t) => (
        <li key={t.id}>
          <Link
            href={`/ingresso/${t.id}`}
            title={
              t.status === "used" && t.checkedInAt
                ? `Entrou ${formatDateTime(t.checkedInAt)}${t.checkedInBy ? ` · ${t.checkedInBy}` : ""}`
                : `${t.holderName} · ${t.lotName}`
            }
            className={cn(
              "inline-flex min-h-8 items-center gap-1 rounded-lg px-2 py-1 font-mono text-xs font-bold hover:ring-1 hover:ring-white/30",
              TICKET_STATUS[t.status].cls,
            )}
          >
            {t.code}
            <span className="font-sans font-semibold opacity-80">· {TICKET_STATUS[t.status].label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function OrderCard({ order: o, tickets }: { order: Order; tickets: Ticket[] }) {
  return (
    <article className="rounded-(--radius-card) bg-grape/70 p-4 ring-1 ring-white/10">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href={`/pedido/${o.id}`} className="font-mono text-base font-bold text-cream hover:text-pink">
            {o.code}
          </Link>
          <p className="truncate font-semibold">{o.buyer.name}</p>
        </div>
        <StatusBadge status={o.status} channel={o.channel} />
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-lilac">
        <dt className="sr-only">E-mail</dt>
        <dd className="col-span-2 truncate">{o.buyer.email}</dd>
        <dt className="sr-only">Telefone</dt>
        <dd>{maskPhone(o.buyer.phone)}</dd>
        <dt className="sr-only">CPF</dt>
        <dd className="text-right">CPF {redactCpf(o.buyer.cpf)}</dd>
        <dt className="sr-only">Total</dt>
        <dd className="text-cream">
          {o.quantity} ingresso(s) · <strong>{formatBRL(o.totalCents)}</strong>
        </dd>
        <dt className="sr-only">Criado em</dt>
        <dd className="text-right">{formatDateTime(o.createdAt)}</dd>
      </dl>
      {tickets.length > 0 && (
        <div className="mt-3 border-t border-white/10 pt-3">
          <TicketList tickets={tickets} />
        </div>
      )}
    </article>
  );
}
