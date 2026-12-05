import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { EVENT } from "@/config/event";
import { getStore } from "@/lib/db";
import { hasInfinitePay, salesEnabled } from "@/lib/env";
import { Header } from "@/components/site/Header";
import { Footer } from "@/components/site/Footer";
import { Card, Container, Sparkle, Squiggle } from "@/components/ui/primitives";
import { CheckoutForm } from "@/components/checkout/CheckoutForm";
import { EventSummaryCard } from "@/components/checkout/EventSummaryCard";

export const metadata: Metadata = {
  title: "Comprar ingresso",
  description: `Compre seu ingresso para o ${EVENT.name} ${EVENT.edition} com PIX e receba o QR Code na hora.`,
  alternates: { canonical: "/checkout" },
};

export default function CheckoutPage() {
  return (
    <>
      <Header cta={false} />
      <main className="relative flex-1 overflow-x-clip bg-brand pb-12 pt-6 sm:pt-10 lg:pb-20">
        <Squiggle className="pointer-events-none absolute -right-16 top-24 w-72 text-white/10" strokeWidth={8} />
        <Sparkle className="pointer-events-none absolute left-6 top-6 size-4 text-pink/70 motion-safe:animate-float" />
        <Container className="relative">
          <header className="max-w-2xl">
            <p className="font-script text-2xl text-pink-soft">bora pro show?</p>
            <h1 className="font-display text-3xl font-black uppercase leading-[0.95] tracking-tight sm:text-5xl">
              Garanta seu <span className="text-gradient">ingresso</span>
            </h1>
            <p className="mt-3 text-sm text-lilac sm:text-base">
              {hasInfinitePay() ? "Pague com PIX ou cartão" : "Pague com PIX"} e receba seu ingresso com QR Code na hora, aqui e no seu e-mail.
            </p>
          </header>

          <div className="mt-6 grid gap-5 lg:mt-10 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-8">
            <div className="lg:order-2 lg:sticky lg:top-24">
              <EventSummaryCard />
              <TrustList />
            </div>
            <div className="lg:order-1">
              <Suspense fallback={<FormSkeleton />}>
                <CheckoutLoader />
              </Suspense>
            </div>
          </div>
        </Container>
      </main>
      <Footer />
      {/* Espaço DEPOIS do rodapé: a barra fixa de pagamento não cobre os links do rodapé no celular. */}
      <div aria-hidden className="h-[calc(8rem+env(safe-area-inset-bottom))] bg-night lg:hidden" />
    </>
  );
}

/** Lê disponibilidade em tempo real (fora do shell estático). */
async function CheckoutLoader() {
  await connection();
  const availability = await getStore().getAvailability();
  return <CheckoutForm initialAvailability={availability} salesEnabled={salesEnabled()} hostedCheckout={hasInfinitePay()} />;
}

function TrustList() {
  const items = [
    hasInfinitePay() ? "PIX ou cartão, aprovado em segundos" : "Pagamento PIX aprovado em segundos",
    "QR Code individual e assinado por ingresso",
    "Ingresso também enviado por e-mail",
  ];
  return (
    <ul className="mt-4 hidden gap-2 text-sm text-lilac sm:grid">
      {items.map((t) => (
        <li key={t} className="flex items-center gap-2">
          <Sparkle className="size-3.5 shrink-0 text-pink" />
          {t}
        </li>
      ))}
    </ul>
  );
}

function FormSkeleton() {
  return (
    <div className="grid gap-5" aria-busy="true" aria-label="Carregando disponibilidade">
      {[120, 340].map((h) => (
        <Card key={h} className="animate-pulse">
          <div className="h-5 w-40 rounded-full bg-white/10" />
          <div className="mt-4 rounded-2xl bg-white/5" style={{ height: h - 60 }} />
        </Card>
      ))}
    </div>
  );
}
