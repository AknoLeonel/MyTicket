import type { Metadata } from "next";
import { Suspense } from "react";
import { EVENT } from "@/config/event";
import { formatBRLShort } from "@/lib/format";
import { Header } from "@/components/site/Header";
import { Footer } from "@/components/site/Footer";
import { JsonLd, buildEventJsonLd } from "@/components/site/JsonLd";
import { MotionProvider } from "@/components/landing/motion";
import { Hero } from "@/components/landing/Hero";
import { Marquee } from "@/components/landing/decor";
import { Lineup } from "@/components/landing/Lineup";
import { Lots } from "@/components/landing/Lots";
import { SalesPoints } from "@/components/landing/SalesPoints";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { EventInfo } from "@/components/landing/EventInfo";
import { Faq } from "@/components/landing/Faq";
import { Sponsors } from "@/components/landing/Sponsors";
import { StickyCta } from "@/components/landing/StickyCta";
import { loadLandingData } from "@/components/landing/data";
import { headliner } from "@/components/landing/content";
import { fallbackCurrentLot } from "@/components/landing/lot-status";

const title = `${EVENT.name} ${EVENT.edition} — Ingressos | ${EVENT.venue.city}`;

/** canonical/og:url só da home (não herdados pelas outras páginas). */
export const metadata: Metadata = {
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    url: "/",
    siteName: EVENT.name,
    title,
    description: EVENT.description,
  },
};

/**
 * Landing do Forró Eletro. O shell (textos, line-up, FAQ...) é prerenderizado;
 * só os trechos com estoque ao vivo ficam dentro de <Suspense> e chegam por
 * streaming (ver components/landing/data.ts).
 */
export default function HomePage() {
  const marquee = [`${EVENT.name} ${EVENT.edition}`, headliner.name, "Ao vivo", EVENT.venue.city];

  return (
    <MotionProvider>
      <Header />
      <main id="conteudo" className="flex-1 overflow-x-clip">
        <Hero />

        <div className="relative -mt-6 space-y-3 py-6">
          <Marquee items={marquee} className="bg-pink text-night" />
          <Marquee items={["Ingresso no PIX", "QR Code na hora", "Entrada sem fila"]} className="bg-cream text-grape" tilt="rotate-1" reverse duration="34s" />
        </div>

        <Lineup />
        <Lots />
        <SalesPoints />
        <HowItWorks />
        <EventInfo />
        <Faq />
        <Sponsors />
        {/* espaço para a barra fixa de compra no mobile não cobrir o rodapé */}
      </main>
      <Footer />
      {/* Espaço DEPOIS do rodapé para a barra fixa (StickyCta) não cobrir a última linha dele no celular. */}
      <div aria-hidden className="h-[calc(6rem+env(safe-area-inset-bottom))] bg-night md:hidden" />

      <Suspense fallback={null}>
        <LiveExtras />
      </Suspense>
    </MotionProvider>
  );
}

/** JSON-LD (com disponibilidade por lote) + barra fixa de compra no mobile. */
async function LiveExtras() {
  const { availability } = await loadLandingData();
  const lot = availability?.currentLot ?? fallbackCurrentLot();
  return (
    <>
      <JsonLd data={buildEventJsonLd(availability)} />
      <StickyCta
        lotName={lot.name}
        priceLabel={formatBRLShort(lot.priceCents)}
        soldOut={availability?.soldOut ?? false}
      />
    </>
  );
}
