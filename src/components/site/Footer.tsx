import Link from "next/link";
import { EVENT } from "@/config/event";
import { Container, Logo, Squiggle } from "@/components/ui/primitives";

/** Ano atual em cache (com cacheComponents, `new Date()` fora de cache bloquearia o prerender). */
async function CurrentYear() {
  "use cache";
  return <>{new Date().getFullYear()}</>;
}

const linkClass =
  "inline-flex min-h-11 items-center text-sm text-cream/85 underline-offset-4 transition-colors hover:text-pink hover:underline";

/** Rodapé do site (server component). Uso: <Footer /> */
export function Footer() {
  const org = EVENT.organizer;

  return (
    <footer className="relative mt-auto overflow-hidden border-t border-white/10 bg-night">
      <Squiggle className="absolute -right-8 top-6 w-48 text-violet/30" strokeWidth={8} />
      <Container className="relative py-12">
        <div className="grid gap-10 sm:grid-cols-[1.3fr_1fr_1fr]">
          <div>
            <Logo className="text-cream" />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-lilac">
              Venda oficial de ingressos do {EVENT.name} {EVENT.edition} em {EVENT.venue.city} ({EVENT.venue.state}).
              Realização: {org.name}.
            </p>
          </div>

          <nav aria-label="Links úteis">
            <p className="font-display text-xs font-bold uppercase tracking-wider text-pink">Ingressos</p>
            <ul className="mt-2">
              <li>
                <Link href="/checkout" className={linkClass}>
                  Comprar ingresso
                </Link>
              </li>
              <li>
                <Link href="/meus-ingressos" className={linkClass}>
                  Meus ingressos
                </Link>
              </li>
              <li>
                <Link href="/#faq" className={linkClass}>
                  Perguntas frequentes
                </Link>
              </li>
              <li>
                <Link href="/#politica" className={linkClass}>
                  Política de reembolso
                </Link>
              </li>
              <li>
                <Link href="/#termos" className={linkClass}>
                  Termos de compra
                </Link>
              </li>
            </ul>
          </nav>

          <div>
            <p className="font-display text-xs font-bold uppercase tracking-wider text-pink">Contato</p>
            <ul className="mt-2">
              {org.contacts.map((c) => (
                <li key={c.whatsapp}>
                  <a
                    href={`https://wa.me/${c.whatsapp}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={linkClass}
                    aria-label={`WhatsApp ${c.display}`}
                  >
                    WhatsApp {c.display}
                  </a>
                </li>
              ))}
              {org.email && (
                <li>
                  <a href={`mailto:${org.email}`} className={linkClass}>
                    {org.email}
                  </a>
                </li>
              )}
              {org.instagram && (
                <li>
                  <a href={org.instagram} target="_blank" rel="noopener noreferrer" className={linkClass}>
                    Instagram
                  </a>
                </li>
              )}
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col-reverse items-start justify-between gap-3 border-t border-white/10 pt-6 text-xs text-lilac sm:flex-row sm:items-center">
          <p>
            © <CurrentYear /> {org.name}. Todos os direitos reservados.
          </p>
          <Link
            href="/admin/scanner"
            className="inline-flex min-h-11 items-center gap-1.5 text-xs text-lilac/80 hover:text-cream"
            prefetch={false}
          >
            <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} aria-hidden>
              <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16" strokeLinecap="round" />
            </svg>
            Portaria
          </Link>
        </div>
      </Container>
    </footer>
  );
}
