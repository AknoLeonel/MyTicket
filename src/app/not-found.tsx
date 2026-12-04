import type { Metadata } from "next";
import { Blob, ButtonLink, Container, Sparkle, Squiggle } from "@/components/ui/primitives";
import { Header } from "@/components/site/Header";
import { Footer } from "@/components/site/Footer";

export const metadata: Metadata = {
  title: "Página não encontrada",
  robots: { index: false, follow: true },
};

/** 404 com a identidade do evento. */
export default function NotFound() {
  return (
    <>
      <Header />
      <main className="relative isolate flex flex-1 items-center overflow-hidden bg-brand py-20">
        <Blob className="absolute -right-24 -top-16 -z-10 size-80 animate-float text-pink/70" />
        <Sparkle className="absolute left-[10%] top-[18%] size-6 animate-float text-cream" />
        <Container className="text-center">
          <p className="-rotate-3 font-script text-3xl text-pink">ih, se perdeu?</p>
          <h1 className="mt-2 font-display text-[clamp(5rem,30vw,12rem)] font-black leading-none tracking-[-0.06em] text-cream">
            404
          </h1>
          <Squiggle className="mx-auto mt-2 h-6 w-36 text-cream" />
          <p className="mx-auto mt-6 max-w-sm text-lilac">
            Essa página não existe ou o link expirou. Se você comprou ingresso, recupere em “Meus ingressos”.
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <ButtonLink href="/" size="lg">
              Voltar para o início
            </ButtonLink>
            <ButtonLink href="/meus-ingressos" variant="ghost" size="lg">
              Meus ingressos
            </ButtonLink>
          </div>
        </Container>
      </main>
      <Footer />
    </>
  );
}
