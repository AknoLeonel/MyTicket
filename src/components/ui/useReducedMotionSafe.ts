"use client";

import { useSyncExternalStore } from "react";

/**
 * prefers-reduced-motion SEM divergência de hidratação.
 *
 * O useReducedMotion() do motion devolve null no servidor e o valor real já no
 * primeiro render do cliente — quem renderiza algo diferente com base nele
 * (confete, `initial`) quebra a hidratação. Com useSyncExternalStore o React usa
 * o snapshot do servidor (false) durante a hidratação e só depois troca para o
 * valor real; em navegação client-side o valor real vale desde o primeiro render.
 */
const QUERY = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

export function useReducedMotionSafe(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
}
