import { EVENT, type Artist } from "@/config/event";

/** Visões tipadas (alargadas) da config do evento, usadas pela landing e pelo JSON-LD. */
export const artists: readonly Artist[] = EVENT.artists;
export const headliner: Artist = artists.find((a) => a.headliner) ?? artists[0];
/** Só artistas confirmados aparecem no line-up e no JSON-LD (nomes provisórios ficam de fora). */
export const confirmedArtists: readonly Artist[] = artists.filter((a) => a.confirmed !== false && !a.surprise);
/** Atrações surpresa (spoiler): card misterioso no line-up, sem nome em lugar nenhum. */
export const surprises: readonly Artist[] = artists.filter((a) => a.surprise);
/** "2 atrações surpresa" / "1 atração surpresa" / "". */
export const surpriseText: string =
  surprises.length === 0 ? "" : surprises.length === 1 ? "1 atração surpresa" : `${surprises.length} atrações surpresa`;
export const guests: readonly Artist[] = confirmedArtists.filter((a) => a !== headliner);
/** Há convidados ainda não anunciados → card "+ convidados em breve". */
export const hasUnannouncedGuests: boolean = artists.some((a) => a !== headliner && a.confirmed === false);

/** "RDEZ + 2 atrações surpresa" (+ "e convidados" se houver nomes ainda não anunciados). */
export const lineupText: string =
  [...confirmedArtists.map((a) => a.name), ...(surpriseText ? [surpriseText] : [])].join(" + ") +
  (hasUnannouncedGuests ? " e convidados" : "");

/** TODO(organizador): confirmar a data de abertura das vendas (usada no JSON-LD `validFrom`). */
export const SALES_OPEN_AT = "2026-12-01T00:00:00-03:00";
