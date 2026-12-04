import type { MetadataRoute } from "next";
import { SITE_URL } from "@/config/event";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Áreas privadas: painel, API e páginas com token de pedido/ingresso na URL.
      disallow: ["/admin", "/api", "/pedido", "/ingresso"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
