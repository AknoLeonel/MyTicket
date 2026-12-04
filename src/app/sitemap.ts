import type { MetadataRoute } from "next";
import { SITE_URL } from "@/config/event";

/** Somente páginas públicas e indexáveis (pedidos/ingressos/admin ficam de fora). */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_URL}/`, changeFrequency: "daily", priority: 1 },
    { url: `${SITE_URL}/checkout`, changeFrequency: "weekly", priority: 0.8 },
  ];
}
