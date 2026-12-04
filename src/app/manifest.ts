import type { MetadataRoute } from "next";
import { EVENT } from "@/config/event";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${EVENT.name} ${EVENT.edition} — Ingressos`,
    short_name: EVENT.name,
    description: EVENT.description,
    lang: "pt-BR",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#13042a",
    theme_color: "#13042a",
    categories: ["entertainment", "music", "events"],
    // Rotas geradas por src/app/icon.tsx (generateImageMetadata) e apple-icon.tsx.
    icons: [
      { src: "/icon/192", sizes: "192x192", type: "image/png" },
      { src: "/icon/512", sizes: "512x512", type: "image/png" },
      { src: "/icon/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
