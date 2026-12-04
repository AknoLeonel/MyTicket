import Link from "next/link";
import type { ReactNode } from "react";
import { Logo, Squiggle, cn } from "@/components/ui/primitives";
import { hasSupabase, isDemoMode } from "@/lib/env";
import { LogoutButton } from "./LogoutButton";

type Section = "dashboard" | "pedidos" | "parceiros" | "scanner";

const NAV: { id: Section; href: string; label: string }[] = [
  { id: "dashboard", href: "/admin", label: "Painel" },
  { id: "pedidos", href: "/admin/pedidos", label: "Pedidos" },
  { id: "parceiros", href: "/admin/parceiros", label: "Revenda" },
  { id: "scanner", href: "/admin/scanner", label: "Leitor QR" },
];

/** Aviso de ambiente sem banco/pagamento reais. */
export function DemoBanner() {
  const memory = !hasSupabase();
  const demo = isDemoMode();
  if (!memory && !demo) return null;
  return (
    <div role="status" className="bg-warning px-4 py-2 text-center text-xs font-bold text-night sm:text-sm">
      {memory ? "Modo demonstração — dados em memória (somem ao reiniciar o servidor)" : "Modo demonstração"}
      {demo && " · pagamentos simulados"}
    </div>
  );
}

/** Moldura das páginas do painel (cabeçalho + navegação). Server Component. */
export function AdminShell({
  operator,
  active,
  children,
}: {
  operator: string;
  active: Section;
  children: ReactNode;
}) {
  return (
    <>
      <DemoBanner />
      <header className="sticky top-0 z-30 border-b border-white/10 bg-night/85 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <Link href="/admin" className="shrink-0" aria-label="Painel MyTicket">
            <Logo className="text-base" />
          </Link>
          <div className="flex min-w-0 items-center gap-2">
            <span className="hidden truncate text-xs text-lilac sm:inline" title="Operador">
              Operador: <strong className="text-cream">{operator}</strong>
            </span>
            <LogoutButton />
          </div>
        </div>
        <nav aria-label="Seções do painel" className="mx-auto w-full max-w-6xl px-4 pb-2 sm:px-8">
          <ul className="flex gap-1 overflow-x-auto">
            {NAV.map((item) => (
              <li key={item.id}>
                <Link
                  href={item.href}
                  aria-current={item.id === active ? "page" : undefined}
                  className={cn(
                    "inline-flex h-11 items-center rounded-full px-4 text-sm font-bold whitespace-nowrap transition-colors",
                    item.id === active ? "bg-pink text-night" : "text-lilac hover:bg-white/10 hover:text-cream",
                  )}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main className="relative mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-8 sm:py-10">{children}</main>
      <footer className="mx-auto w-full max-w-6xl px-4 pb-8 sm:px-8">
        <Squiggle className="h-4 w-24 text-white/15" strokeWidth={6} />
      </footer>
    </>
  );
}

/** Esqueleto mostrado enquanto a sessão/dados carregam (fallback dos Suspense). */
export function AdminSkeleton({ label = "Carregando painel…" }: { label?: string }) {
  return (
    <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-8" aria-busy="true">
      <p className="sr-only">{label}</p>
      <div className="h-8 w-48 animate-pulse rounded-full bg-white/10" />
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-32 animate-pulse rounded-(--radius-card) bg-white/5" />
        ))}
      </div>
    </div>
  );
}
