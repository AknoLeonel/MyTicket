import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { EVENT } from "@/config/event";
import { getStore } from "@/lib/db";
import { ticketQrDataUrl } from "@/lib/tickets/render";
import { Header } from "@/components/site/Header";
import { Footer } from "@/components/site/Footer";
import { Container, Sparkle, Squiggle } from "@/components/ui/primitives";
import { TicketCard } from "@/components/ticket/TicketCard";
import { TicketActions } from "@/components/ticket/TicketActions";

export const metadata: Metadata = {
  title: "Seu ingresso",
  // A URL é o próprio acesso ao ingresso: nunca indexar nem seguir.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <>
      <div className="print:hidden">
        <Header />
      </div>
      <main className="relative flex-1 overflow-hidden bg-brand py-8 sm:py-12 print:bg-none print:bg-white print:py-0">
        <Squiggle className="pointer-events-none absolute -left-20 top-40 w-80 text-white/10 print:hidden" strokeWidth={8} />
        <Sparkle className="pointer-events-none absolute right-8 top-10 size-5 text-pink motion-safe:animate-float print:hidden" />
        <Container className="relative max-w-xl">
          <Suspense fallback={<TicketSkeleton />}>
            <TicketContent params={params} />
          </Suspense>
        </Container>
      </main>
      <div className="print:hidden">
        <Footer />
      </div>
    </>
  );
}

async function TicketContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  await connection();
  const found = await getStore().getTicket(id);
  // Só exibimos ingressos de pedidos pagos (pendente/expirado não tem ingresso válido).
  if (!found || found.order.status !== "paid") notFound();
  const { ticket, order } = found;
  const qr = await ticketQrDataUrl(ticket.id);

  return (
    <div className="grid gap-6">
      <div className="text-center print:hidden">
        <p className="font-script text-2xl text-pink-soft">tá garantido!</p>
        <h1 className="font-display text-2xl font-black uppercase tracking-tight sm:text-3xl">Seu ingresso</h1>
        <p className="mt-1 text-sm text-lilac">
          Pedido <span className="font-mono">{order.code}</span>
        </p>
      </div>

      <TicketCard ticket={ticket} qrDataUrl={qr} />

      {ticket.status === "valid" ? (
        <p className="mx-auto flex max-w-sm items-center justify-center gap-2 rounded-full bg-night/50 px-4 py-2 text-center text-sm text-lilac ring-1 ring-white/10 print:hidden">
          <SunIcon />
          Aumente o brilho da tela na portaria
        </p>
      ) : null}

      <TicketActions />

      <div className="text-center print:hidden">
        <Link
          href={`/pedido/${order.id}`}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-pink-soft underline-offset-4 hover:underline"
        >
          ← Ver todos os ingressos do pedido
        </Link>
      </div>

      <p className="hidden text-center text-xs text-black print:block">
        {EVENT.name} {EVENT.edition} · MyTicket · Pedido {order.code}
      </p>
    </div>
  );
}

function SunIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4 shrink-0 text-warning" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" strokeLinecap="round" />
    </svg>
  );
}

function TicketSkeleton() {
  return (
    <div className="grid gap-6" aria-busy="true" aria-label="Carregando ingresso">
      <div className="mx-auto h-8 w-48 animate-pulse rounded-full bg-white/10" />
      <div className="mx-auto h-[560px] w-full max-w-sm animate-pulse rounded-(--radius-card) bg-white/10" />
    </div>
  );
}
