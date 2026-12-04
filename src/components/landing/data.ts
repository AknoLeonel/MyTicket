import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { salesEnabled } from "@/lib/env";
import type { Availability } from "@/lib/types";

export type LandingData = {
  /** null = não foi possível ler o estoque agora (banco fora do ar etc.). */
  availability: Availability | null;
  /** Existe meio de pagamento habilitado (real ou demo autorizado). */
  salesOpen: boolean;
};

/**
 * Leitura ao vivo do estoque para a landing.
 *
 * - `connection()` garante que a leitura aconteça por requisição (com
 *   cacheComponents, um store em memória seria "congelado" no prerender).
 * - `cache()` do React deduplica: hero, lotes, CTA fixo e JSON-LD chamam esta
 *   função, mas o banco é consultado uma única vez por requisição.
 *
 * Sempre chamar de dentro de um <Suspense>.
 */
export const loadLandingData = cache(async (): Promise<LandingData> => {
  await connection();
  let availability: Availability | null = null;
  try {
    availability = await getStore().getAvailability();
  } catch (err) {
    console.error("[landing] falha ao ler disponibilidade", err instanceof Error ? err.message : err);
  }
  return { availability, salesOpen: salesEnabled() };
});
