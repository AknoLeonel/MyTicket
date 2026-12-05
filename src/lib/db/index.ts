import "server-only";
import { hasSupabase, realSalesMisconfigured } from "@/lib/env";
import { getMemoryStore } from "./memory";
import { SupabaseStore } from "./supabase";
import type { Store } from "./store";

export type { Store } from "./store";

/**
 * Ponto único de acesso ao banco.
 *  - Supabase configurado (URL + service role) → SupabaseStore (produção)
 *  - Caso contrário → MemoryStore (modo demo; singleton no globalThis)
 */
let cached: Store | null = null;

export function getStore(): Store {
  if (cached) return cached;
  if (realSalesMisconfigured()) {
    // salesEnabled() já fecha as vendas nesse caso; o log deixa o erro óbvio no deploy.
    console.error(
      "[db] ERRO DE CONFIGURAÇÃO: Pagamento real ativo em produção sem Supabase. Vendas desativadas até configurar NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.",
    );
  }
  cached = hasSupabase() ? new SupabaseStore() : getMemoryStore();
  return cached;
}
