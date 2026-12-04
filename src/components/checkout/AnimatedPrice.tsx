"use client";

import { animate } from "motion/react";
import { useReducedMotionSafe } from "@/components/ui/useReducedMotionSafe";
import { useEffect, useRef, useState } from "react";
import { formatBRL } from "@/lib/format";

/**
 * Valor em reais que "rola" até o novo número quando muda (number ticker).
 * Anima só o texto (sem layout), e respeita prefers-reduced-motion.
 */
export function AnimatedPrice({ cents, className }: { cents: number; className?: string }) {
  const reduce = useReducedMotionSafe();
  const [display, setDisplay] = useState(cents);
  const fromRef = useRef(cents);

  useEffect(() => {
    if (reduce) {
      fromRef.current = cents;
      return;
    }
    const controls = animate(fromRef.current, cents, {
      duration: 0.45,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => {
        fromRef.current = v;
        setDisplay(Math.round(v));
      },
    });
    return () => controls.stop();
  }, [cents, reduce]);

  const shown = reduce ? cents : display;
  return (
    <span className={className}>
      {/* Leitores de tela recebem o valor final, não os quadros intermediários */}
      <span aria-hidden>{formatBRL(shown)}</span>
      <span className="sr-only">{formatBRL(cents)}</span>
    </span>
  );
}
