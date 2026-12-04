import { EVENT, SITE_URL } from "@/config/event";
import type { Availability } from "@/lib/types";
import { lotViews, type LotState } from "@/components/landing/lot-status";
import { confirmedArtists, SALES_OPEN_AT } from "@/components/landing/content";

const AVAILABILITY: Record<LotState, string> = {
  vigente: "https://schema.org/InStock",
  esgotado: "https://schema.org/SoldOut",
  "em-breve": "https://schema.org/PreOrder", // não emitido (filtrado em offers)
  encerrado: "https://schema.org/Discontinued", // não emitido (filtrado em offers)
};

/** Monta o objeto schema.org MusicEvent do show (com ofertas por lote). */
export function buildEventJsonLd(availability: Availability | null) {
  const url = `${SITE_URL}/`;
  const lots = lotViews(availability);
  return {
    "@context": "https://schema.org",
    "@type": "MusicEvent",
    name: `${EVENT.name} ${EVENT.edition}`,
    description: EVENT.description,
    url,
    image: [`${SITE_URL}/opengraph-image`],
    startDate: EVENT.startsAt,
    endDate: EVENT.endsAt,
    doorTime: EVENT.doorsOpenAt,
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    typicalAgeRange: `${EVENT.minAge}-`,
    location: {
      "@type": "Place",
      name: EVENT.venue.name,
      address: {
        "@type": "PostalAddress",
        streetAddress: EVENT.venue.address,
        addressLocality: EVENT.venue.city,
        addressRegion: EVENT.venue.state,
        postalCode: EVENT.venue.postalCode,
        addressCountry: EVENT.venue.country,
      },
    },
    // Só artistas confirmados (nomes provisórios não viram "performer" no Google).
    performer: confirmedArtists.map((a) => ({
      "@type": "MusicGroup",
      name: a.name,
      ...(a.instagram ? { sameAs: [a.instagram] } : {}),
    })),
    organizer: {
      "@type": "Organization",
      name: EVENT.organizer.name,
      url: SITE_URL,
      ...(EVENT.organizer.email ? { email: EVENT.organizer.email } : {}),
      ...(EVENT.organizer.whatsapp ? { telephone: `+${EVENT.organizer.whatsapp}` } : {}),
    },
    // Lote futuro não é oferecido agora (PreOrder enganaria): só vigente/esgotado.
    offers: lots.filter((lot) => lot.state === "vigente" || lot.state === "esgotado").map((lot) => ({
      "@type": "Offer",
      name: lot.name,
      price: (lot.priceCents / 100).toFixed(2),
      priceCurrency: "BRL",
      availability: AVAILABILITY[lot.state],
      url: `${SITE_URL}/checkout`,
      validFrom: lot.startsAt ?? SALES_OPEN_AT,
      ...(lot.endsAt ? { validThrough: lot.endsAt } : {}),
      ...(lot.remaining !== null ? { inventoryLevel: { "@type": "QuantitativeValue", value: lot.remaining } } : {}),
    })),
  };
}

/**
 * Injeta JSON-LD. `<` é escapado para impedir que qualquer string feche a tag
 * <script> (recomendação da doc do Next para JSON-LD).
 */
export function JsonLd({ data }: { data: object }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}
