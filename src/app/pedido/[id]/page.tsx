import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { after, connection } from "next/server";
import { Suspense } from "react";
import { EVENT, SITE_URL } from "@/config/event";
import { ticketMessage, whatsappHref } from "@/components/partners/links";
import { getStore } from "@/lib/db";
import { isDemoMode } from "@/lib/env";
import { confirmInfinitePayPayment, ensureTicketsEmailed, syncPaymentStatus } from "@/lib/orders/service";
import { formatBRL } from "@/lib/format";
import { ticketQrDataUrl } from "@/lib/tickets/render";
import type { Order, Ticket } from "@/lib/types";
import { Header } from "@/components/site/Header";
import { Footer } from "@/components/site/Footer";
import { ButtonLink, Card, Container, Sparkle, Squiggle, buttonClass } from "@/components/ui/primitives";
import { EventSummaryCard } from "@/components/checkout/EventSummaryCard";
import { PixPayment } from "@/components/order/PixPayment";
import { HostedPayment } from "@/components/order/HostedPayment";
import { Celebration } from "@/components/order/Celebration";
import { PrintButton } from "@/components/order/PrintButton";
import { TicketCard } from "@/components/ticket/TicketCard";

export const metadata: Metadata = {
  title: "Seu pedido",
  // O id do pedido funciona como token de acesso: nunca indexar.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function OrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  return (
    <>
      <div className="print:hidden">
        <Header />
      </div>
      <main className="relative flex-1 overflow-hidden bg-brand py-8 sm:py-12 print:bg-none print:bg-white print:py-0">
        <Squiggle className="pointer-events-none absolute -right-20 top-10 w-80 text-white/10 print:hidden" strokeWidth={8} />
        <Container className="relative">
          <Suspense fallback={<OrderSkeleton />}>
            <OrderContent params={params} searchParams={searchParams} />
          </Suspense>
        </Container>
      </main>
      <div className="print:hidden">
        <Footer />
      </div>
    </>
  );
}

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");

async function OrderContent({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!UUID_RE.test(id)) notFound();
  await connection();
  const store = getStore();
  let order = await store.getOrder(id);
  if (!order) notFound();

  // Fallback do webhook ao (re)abrir a página: um PIX pago perto do fim do prazo,
  // ou com a aba fechada, é reconhecido aqui mesmo que o pedido já conste como expirado.
  if (order.payment.provider === "mercadopago" && (order.status === "pending" || order.status === "expired")) {
    order = await syncPaymentStatus(order, { force: order.status === "expired" });
  }

  // InfinitePay: o comprador volta com ?order_nsu&slug&transaction_nsu. Os parâmetros
  // vêm do navegador (não confiáveis): o pagamento é conferido em /payment_check.
  let returned = false;
  if (order.payment.provider === "infinitepay" && (order.status === "pending" || order.status === "expired")) {
    const transactionNsu = one(sp.transaction_nsu);
    const slug = one(sp.slug);
    const orderNsu = one(sp.order_nsu);
    if (transactionNsu && slug && (!orderNsu || orderNsu === order.id)) {
      returned = true;
      try {
        order = (await confirmInfinitePayPayment(order, { transactionNsu, slug })).order;
      } catch (err) {
        console.error("[pedido] falha ao conferir InfinitePay:", err instanceof Error ? err.message : "desconhecido");
      }
    }
  }

  if (order.status === "paid") {
    const tickets = await store.getTicketsByOrder(order.id);
    if (!order.emailSentAt && order.channel === "online") {
      const paid = order;
      after(() => ensureTicketsEmailed(paid, tickets)); // reenvio de e-mail que falhou antes
    }
    return <PaidOrder order={order} tickets={tickets} />;
  }
  if (order.status === "pending" && order.payment.provider === "infinitepay" && order.payment.checkoutUrl) {
    return (
      <div className="grid gap-6">
        <header className="mx-auto w-full max-w-xl">
          <p className="font-script text-2xl text-pink-soft">quase lá!</p>
          <h1 className="font-display text-3xl font-black uppercase leading-[0.95] tracking-tight sm:text-4xl">
            Finalize o <span className="text-gradient">pagamento</span>
          </h1>
          <p className="mt-2 text-sm text-lilac">
            Seus ingressos estão reservados. Pague com PIX ou cartão dentro do prazo para garantir.
          </p>
        </header>
        <HostedPayment
          orderId={order.id}
          code={order.code}
          quantity={order.quantity}
          lines={order.lines}
          totalCents={order.totalCents}
          expiresAt={order.expiresAt}
          checkoutUrl={order.payment.checkoutUrl}
          returned={returned}
        />
      </div>
    );
  }
  if (order.status === "pending") {
    return (
      <div className="grid gap-6">
        <header className="max-w-2xl">
          <p className="font-script text-2xl text-pink-soft">quase lá!</p>
          <h1 className="font-display text-3xl font-black uppercase leading-[0.95] tracking-tight sm:text-4xl">
            Pague com <span className="text-gradient">PIX</span>
          </h1>
          <p className="mt-2 text-sm text-lilac">
            Seus ingressos estão reservados. Pague dentro do prazo para garantir.
          </p>
        </header>
        <PixPayment
          orderId={order.id}
          code={order.code}
          quantity={order.quantity}
          lines={order.lines}
          totalCents={order.totalCents}
          expiresAt={order.expiresAt}
          pixCode={order.payment.pixCode}
          pixQrBase64={order.payment.pixQrBase64}
          demo={isDemoMode()}
        />
      </div>
    );
  }
  return <ClosedOrder order={order} />;
}

async function PaidOrder({ order, tickets }: { order: Order; tickets: Ticket[] }) {
  // QRs só para a versão impressa (lista compacta não mostra QR na tela).
  const qrs = await Promise.all(tickets.map((t) => ticketQrDataUrl(t.id)));
  const first = tickets[0];
  const online = order.channel === "online";
  const orderUrl = `${SITE_URL}/pedido/${order.id}`;

  return (
    <>
      <div className="mx-auto grid max-w-2xl gap-6 print:hidden">
        <Celebration
          title={online ? "Pagamento confirmado!" : order.channel === "cortesia" ? "Cortesia confirmada!" : "Ingresso garantido!"}
          subtitle={
            order.channel === "cortesia" ? `Pedido ${order.code}` : `Pedido ${order.code} · ${formatBRL(order.totalCents)}`
          }
        />

        {online ? (
          <p
            role="status"
            className="mx-auto flex items-center gap-2 rounded-full bg-night/50 px-4 py-2 text-sm text-lilac ring-1 ring-white/10"
          >
            <MailIcon />
            Enviamos também para seu e-mail
          </p>
        ) : (
          <p className="mx-auto max-w-md text-center text-sm text-lilac">
            Guarde este link ou tire um print do QR Code. Cada QR libera uma entrada.
          </p>
        )}

        <section aria-labelledby="tickets-title" className="grid gap-3">
          <h2 id="tickets-title" className="font-display text-base font-bold uppercase">
            {tickets.length === 1 ? "Seu ingresso" : `Seus ${tickets.length} ingressos`}
          </h2>
          {tickets.length > 0 ? (
            <ul className="grid gap-3">
              {tickets.map((t, i) => (
                <li key={t.id}>
                  <TicketCard variant="compact" ticket={t} index={i + 1} href={`/ingresso/${t.id}`} />
                </li>
              ))}
            </ul>
          ) : (
            <Card className="text-sm text-lilac">
              Estamos emitindo seus ingressos. Atualize a página em alguns segundos.
            </Card>
          )}
        </section>

        {first ? (
          <div className="grid gap-2">
            {/* wa.me com o próprio número abre a conversa "Você" (mensagem para si mesmo). */}
            <a
              href={whatsappHref(ticketMessage(orderUrl, tickets.length), order.buyer.phone)}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClass(
                "primary",
                "lg",
                "w-full whitespace-nowrap bg-[#25D366]! text-night shadow-none! hover:bg-[#3ee07b]!",
              )}
            >
              <WhatsAppIcon />
              Receber no WhatsApp
            </a>
            <a
              href={whatsappHref(ticketMessage(orderUrl, tickets.length))}
              target="_blank"
              rel="noopener noreferrer"
              className="mx-auto inline-flex min-h-11 items-center text-sm font-semibold text-pink-soft underline-offset-4 hover:underline"
            >
              Mandar para quem vai junto
            </a>
          </div>
        ) : null}

        {first ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <ButtonLink href={`/ingresso/${first.id}`} size="lg">
              <Sparkle className="size-4" />
              {tickets.length === 1 ? "Ver ingresso" : "Ver 1º ingresso"}
            </ButtonLink>
            <PrintButton>Baixar ingressos</PrintButton>
          </div>
        ) : null}

        <EventSummaryCard />

        <p className="text-center text-xs text-lilac/80">
          Cada QR Code libera uma única entrada. Leve também um documento com foto (idade mínima {EVENT.minAge} anos).
        </p>
      </div>

      {/* Versão de impressão: todos os ingressos completos com QR, um por página */}
      <div className="hidden print:block">
        {tickets.map((t, i) => (
          <div key={t.id} className="break-after-page py-6">
            <TicketCard ticket={t} qrDataUrl={qrs[i]} index={i + 1} />
          </div>
        ))}
      </div>
    </>
  );
}

function ClosedOrder({ order }: { order: Order }) {
  const expired = order.status === "expired";
  return (
    <div className="mx-auto grid max-w-xl gap-6 py-6 text-center">
      <div className="relative mx-auto grid size-24 place-items-center rounded-full bg-plum ring-1 ring-white/15">
        <Sparkle className="absolute -right-1 -top-1 size-6 text-pink" />
        <span className="font-display text-4xl font-black text-pink-soft" aria-hidden>
          {expired ? "⏱" : "×"}
        </span>
      </div>
      <div>
        <h1 className="font-display text-2xl font-black uppercase tracking-tight sm:text-3xl">
          {expired ? "Este pedido expirou" : "Pedido cancelado"}
        </h1>
        <p className="mt-2 text-sm text-lilac sm:text-base">
          {expired
            ? `O prazo de ${EVENT.reservationMinutes} minutos para pagar o PIX terminou e os ingressos voltaram para venda. Sem problema: é só fazer um novo pedido.`
            : "O pagamento deste pedido não foi concluído ou foi estornado. Se precisar de ajuda, fale com a gente informando o código do pedido."}
        </p>
        <p className="mt-3 text-xs text-lilac/80">
          Pedido <span className="font-mono text-cream">{order.code}</span>
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <ButtonLink href="/checkout" size="lg">
          Comprar novamente
        </ButtonLink>
        <ButtonLink href="/" size="lg" variant="ghost">
          Voltar ao início
        </ButtonLink>
      </div>
    </div>
  );
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="currentColor" aria-hidden>
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.4.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z" />
    </svg>
  );
}

function MailIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4 shrink-0 text-pink" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m4 7 8 6 8-6" />
    </svg>
  );
}

function OrderSkeleton() {
  return (
    <div className="grid gap-5 lg:grid-cols-2" aria-busy="true" aria-label="Carregando pedido">
      <div className="h-[520px] animate-pulse rounded-(--radius-card) bg-white/10" />
      <div className="h-72 animate-pulse rounded-(--radius-card) bg-white/10" />
    </div>
  );
}
