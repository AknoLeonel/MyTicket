"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, m } from "motion/react";
import { ButtonLink } from "@/components/ui/primitives";

/**
 * Barra de compra fixa no rodapé (somente mobile). Aparece depois que o
 * usuário rola além do hero (`#inicio`). Recebe apenas dados prontos do servidor.
 */
export function StickyCta({
  lotName,
  priceLabel,
  soldOut,
}: {
  lotName: string;
  priceLabel: string;
  soldOut: boolean;
}) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const hero = document.getElementById("inicio");
    if (!hero) return;
    const io = new IntersectionObserver(
      ([entry]) => setVisible(!entry.isIntersecting && entry.boundingClientRect.top < 0),
      { threshold: 0 },
    );
    io.observe(hero);
    return () => io.disconnect();
  }, []);

  if (soldOut) return null;

  return (
    <AnimatePresence>
      {visible && (
        <m.div
          key="sticky-cta"
          initial={{ y: "110%" }}
          animate={{ y: 0 }}
          exit={{ y: "110%" }}
          transition={{ type: "spring", stiffness: 420, damping: 38 }}
          className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-night/85 px-4 pt-3 backdrop-blur-xl md:hidden"
        >
          <div className="mx-auto flex max-w-md items-center justify-between gap-3">
            <div className="leading-tight">
              <p className="text-[11px] font-bold uppercase tracking-wider text-lilac">{lotName}</p>
              <p className="font-display text-2xl font-black text-cream">
                {priceLabel}
                <span className="ml-1 text-xs font-bold text-lilac">/ingresso</span>
              </p>
            </div>
            <ButtonLink href="/checkout" size="md" className="min-w-36">
              Comprar
            </ButtonLink>
          </div>
        </m.div>
      )}
    </AnimatePresence>
  );
}
