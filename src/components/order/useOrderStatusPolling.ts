"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import type { OrderStatus } from "@/lib/types";

/**
 * Consulta GET /api/orders/[id]/status a cada `intervalMs` enquanto o pedido
 * estiver pendente. Pausa com a aba oculta (economia de bateria/dados) e
 * consulta imediatamente ao voltar. Ao chegar num status terminal, para e
 * chama router.refresh() para o servidor renderizar o novo estado.
 */
export function useOrderStatusPolling(orderId: string, { enabled, intervalMs }: { enabled: boolean; intervalMs: number }) {
  const router = useRouter();
  const doneRef = useRef(false);

  useEffect(() => {
    if (!enabled || doneRef.current) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let inFlight: AbortController | null = null;
    let stopped = false;

    const schedule = () => {
      if (stopped || document.hidden) return;
      timer = setTimeout(tick, intervalMs);
    };

    async function tick() {
      timer = null;
      if (stopped || document.hidden) return;
      inFlight = new AbortController();
      try {
        const res = await fetch(`/api/orders/${orderId}/status`, { cache: "no-store", signal: inFlight.signal });
        if (res.ok) {
          const data = (await res.json()) as { status: OrderStatus };
          if (data.status !== "pending") {
            doneRef.current = true;
            stopped = true;
            router.refresh();
            return;
          }
        }
      } catch {
        /* rede instável: tenta de novo no próximo ciclo */
      } finally {
        inFlight = null;
      }
      schedule();
    }

    const onVisibility = () => {
      if (document.hidden) {
        if (timer) clearTimeout(timer);
        timer = null;
      } else if (!timer && !inFlight) {
        void tick(); // voltou para a aba: confere na hora (ex: pagou no app do banco)
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    schedule();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      inFlight?.abort();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [orderId, enabled, intervalMs, router]);
}
