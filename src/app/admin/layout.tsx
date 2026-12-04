import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

/**
 * Layout do painel. Não exige login aqui (o /admin/login vive embaixo dele):
 * cada página chama requireAdmin() dentro do seu <Suspense>.
 */
export const metadata: Metadata = {
  title: { default: "Painel", template: "%s | Painel MyTicket" },
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  alternates: { canonical: null },
};

export const viewport: Viewport = {
  themeColor: "#13042a",
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <div className="flex min-h-dvh flex-1 flex-col bg-night">{children}</div>;
}
