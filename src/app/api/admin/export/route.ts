import { NextResponse } from "next/server";
import { getAdminSessionFromRequest } from "@/lib/auth";
import { EVENT } from "@/config/event";
import { getStore } from "@/lib/db";
import type { Order, Ticket } from "@/lib/types";

const PAGE = 500;
const CHANNEL_LABEL: Record<Order["channel"], string> = { online: "Site (PIX)", revenda: "Revendedor", cortesia: "Cortesia" };
const STATUS_LABEL: Record<Ticket["status"], string> = {
  valid: "Válido",
  used: "Utilizado",
  cancelled: "Cancelado",
};

/** Escapa célula para CSV (separador ;) e neutraliza fórmulas (CSV injection). */
function cell(v: string | number | null | undefined): string {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[";\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** Data/hora no fuso do evento, em formato que o Excel pt-BR entende. */
function dt(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Bahia" }).replace(",", "");
}

function cents(c: number): string {
  return (c / 100).toFixed(2).replace(".", ",");
}

/** GET /api/admin/export → CSV (UTF-8 com BOM, separador ;) de todos os ingressos. */
export async function GET(req: Request) {
  const session = getAdminSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const store = getStore();

  // Todos os ingressos (paginado).
  const tickets: Ticket[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { tickets: page, total } = await store.listTickets({ limit: PAGE, offset });
    tickets.push(...page);
    if (page.length < PAGE || tickets.length >= total) break;
  }

  // Pedidos em lote (menos chamadas que um getOrder por ingresso).
  const orders = new Map<string, Order>();
  for (let offset = 0; ; offset += PAGE) {
    const { orders: page, total } = await store.listOrders({ limit: PAGE, offset });
    for (const o of page) orders.set(o.id, o);
    if (page.length < PAGE || offset + page.length >= total) break;
  }
  for (const t of tickets) {
    if (!orders.has(t.orderId)) {
      const o = await store.getOrder(t.orderId);
      if (o) orders.set(o.id, o);
    }
  }

  const partnerNames = new Map((await store.listPartnerSummaries()).map((s) => [s.partner.id, s.partner.name]));

  const header = [
    "Pedido",
    "Canal",
    "Parceiro",
    "Código do ingresso",
    "Nome no ingresso",
    "Comprador",
    "E-mail",
    "Telefone",
    "Lote",
    "Preço (R$)",
    "Status",
    "Pago em",
    "Check-in em",
    "Check-in por",
  ];
  const rows = tickets.map((t) => {
    const o = orders.get(t.orderId);
    return [
      o?.code ?? "",
      o ? CHANNEL_LABEL[o.channel] : "",
      o?.partnerId ? (partnerNames.get(o.partnerId) ?? "") : "",
      t.code,
      t.holderName,
      o?.buyer.name ?? "",
      o?.buyer.email ?? "",
      o?.buyer.phone ?? "",
      t.lotName,
      cents(t.priceCents),
      STATUS_LABEL[t.status] ?? t.status,
      dt(o?.paidAt ?? null),
      dt(t.checkedInAt),
      t.checkedInBy ?? "",
    ]
      .map(cell)
      .join(";");
  });

  const csv = "﻿" + [header.map(cell).join(";"), ...rows].join("\r\n") + "\r\n";
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="ingressos-${EVENT.slug}-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
