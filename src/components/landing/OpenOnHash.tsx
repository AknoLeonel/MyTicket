"use client";

import { useEffect } from "react";

/**
 * Abre o <details> cujo id corresponde ao #hash da URL (ex: links do rodapé
 * para /#politica e /#termos). Não renderiza nada.
 */
export function OpenOnHash() {
  useEffect(() => {
    const open = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (!id) return;
      const el = document.getElementById(id);
      if (el instanceof HTMLDetailsElement) el.open = true;
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);
  return null;
}
