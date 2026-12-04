import type { Metadata, Viewport } from "next";
import { Unbounded, Plus_Jakarta_Sans, Caveat_Brush } from "next/font/google";
import { EVENT, SITE_URL } from "@/config/event";
import "./globals.css";

const unbounded = Unbounded({ variable: "--font-unbounded", subsets: ["latin"], weight: ["500", "700", "900"] });
const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"] });
const caveat = Caveat_Brush({ variable: "--font-caveat", subsets: ["latin"], weight: "400" });

const title = `${EVENT.name} ${EVENT.edition} — Ingressos | ${EVENT.venue.city}`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: title, template: `%s | ${EVENT.name}` },
  description: EVENT.description,
  applicationName: "MyTicket",
  keywords: [
    "ingressos",
    "show",
    EVENT.venue.city,
    "Bahia",
    "RDEZ",
    EVENT.name,
    "comprar ingresso",
    "PIX",
  ],
  // canonical e og:url ficam na metadata de CADA página (a home define "/"):
  // no layout raiz seriam herdados por todas as páginas, apontando tudo para a home.
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: EVENT.name,
    title,
    description: EVENT.description,
  },
  twitter: { card: "summary_large_image", title, description: EVENT.description },
  robots: { index: true, follow: true },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#13042a",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${unbounded.variable} ${jakarta.variable} ${caveat.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
