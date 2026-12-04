import type { Metadata } from "next";
import { Header } from "@/components/site/Header";
import { Footer } from "@/components/site/Footer";
import { ButtonLink, Container, Sparkle, Squiggle } from "@/components/ui/primitives";
import { LookupForm } from "@/components/ticket/LookupForm";

export const metadata: Metadata = {
  title: "Meus ingressos",
  description: "Recupere seus ingressos informando o e-mail e o CPF usados na compra.",
  robots: { index: false, follow: true },
};

/** Página estática: a busca acontece no cliente via POST /api/tickets/lookup. */
export default function MyTicketsPage() {
  return (
    <>
      <Header />
      <main className="relative flex-1 overflow-hidden bg-brand py-8 sm:py-14">
        <Squiggle className="pointer-events-none absolute -left-16 bottom-24 w-80 text-white/10" strokeWidth={8} />
        <Sparkle className="pointer-events-none absolute right-8 top-8 size-5 text-pink motion-safe:animate-float" />
        <Container className="relative max-w-xl">
          <header className="mb-6">
            <p className="font-script text-2xl text-pink-soft">perdeu o e-mail?</p>
            <h1 className="font-display text-3xl font-black uppercase leading-[0.95] tracking-tight sm:text-4xl">
              Meus <span className="text-gradient">ingressos</span>
            </h1>
            <p className="mt-2 text-sm text-lilac">
              Informe o e-mail e o CPF usados na compra para ver seus pedidos pagos e abrir os QR Codes.
            </p>
          </header>
          <LookupForm />
          <div className="mt-8 text-center">
            <p className="text-sm text-lilac">Ainda não comprou?</p>
            <ButtonLink href="/checkout" variant="ghost" className="mt-2">
              Comprar ingresso
            </ButtonLink>
          </div>
        </Container>
      </main>
      <Footer />
    </>
  );
}
