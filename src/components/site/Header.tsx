import Link from "next/link";
import { ButtonLink, Container, Logo, cn } from "@/components/ui/primitives";

/**
 * Cabeçalho fixo do site (server component, sem JS).
 * Uso: <Header /> — `cta={false}` esconde o botão "Comprar" (ex: no checkout).
 */
export function Header({ cta = true, className }: { cta?: boolean; className?: string }) {
  return (
    <header
      className={cn(
        "sticky top-0 z-50 border-b border-white/10 bg-night/70 backdrop-blur-xl supports-[backdrop-filter]:bg-night/55",
        className,
      )}
    >
      <Container className="flex h-16 items-center justify-between gap-3">
        <Link href="/" aria-label="MyTicket — página inicial do Forró Eletrônico" className="-ml-1 rounded-xl p-1">
          <Logo className="text-cream" />
        </Link>
        <nav aria-label="Principal" className="flex items-center gap-2 sm:gap-3">
          <Link
            href="/meus-ingressos"
            className="inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full text-sm ring-1 ring-white/15 sm:px-3 sm:ring-0 font-semibold text-cream/90 transition-colors hover:bg-white/10 hover:text-cream"
          >
            <svg viewBox="0 0 24 24" className="size-5 text-pink sm:size-4" fill="none" stroke="currentColor" strokeWidth={2.5} aria-hidden>
              <path
                d="M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4V8Z"
                strokeLinejoin="round"
              />
            </svg>
            <span className="sr-only sm:not-sr-only">Meus ingressos</span>
          </Link>
          {cta && (
            <ButtonLink href="/checkout" size="md">
              Comprar
            </ButtonLink>
          )}
        </nav>
      </Container>
    </header>
  );
}
