"use client";

import { LazyMotion, MotionConfig, domAnimation, m, type Variants } from "motion/react";
import type { ReactNode } from "react";

/**
 * Peças de animação client-side da landing. Tudo usa `m.*` + LazyMotion
 * (pacote `domAnimation`, bem menor que o `motion` completo) e anima apenas
 * transform. `reducedMotion="user"` faz o motion desligar movimentos
 * de transform quando o sistema pede "reduzir movimento".
 *
 * IMPORTANTE: nada aqui começa com opacity 0. O HTML do servidor já sai
 * VISÍVEL (CTA, preço, títulos aparecem antes do JS hidratar — 3G no interior
 * da Bahia, JS que falha); a animação só "assenta" a posição depois.
 */

export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}

const EASE = [0.22, 1, 0.36, 1] as const;

/** "Assenta" o conteúdo ao entrar na viewport (uma única vez). Só transform: sempre visível. */
export function Reveal({
  children,
  className,
  delay = 0,
  y = 28,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
}) {
  return (
    <m.div
      className={className}
      initial={{ y }}
      whileInView={{ y: 0 }}
      viewport={{ once: true, margin: "0px 0px -12% 0px" }}
      transition={{ duration: 0.7, ease: EASE, delay }}
    >
      {children}
    </m.div>
  );
}

const staggerParent: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.09, delayChildren: 0.05 } },
};
const staggerChild: Variants = {
  hidden: { y: 22 },
  show: { y: 0, transition: { duration: 0.65, ease: EASE } },
};

/** Container de entrada escalonada (hero). Os filhos devem ser <StaggerItem>. */
export function Stagger({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <m.div className={className} variants={staggerParent} initial="hidden" animate="show">
      {children}
    </m.div>
  );
}

export function StaggerItem({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <m.div className={className} variants={staggerChild}>
      {children}
    </m.div>
  );
}

/**
 * Item que entra só com transform (sem opacity 0) — usado no título do hero
 * para não atrasar o LCP: o texto é pintado de imediato e apenas "assenta".
 */
export function SettleIn({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  return (
    <m.div
      className={className}
      initial={{ y: 18, rotate: -1.5, scale: 0.98 }}
      animate={{ y: 0, rotate: 0, scale: 1 }}
      transition={{ duration: 0.9, ease: EASE, delay }}
    >
      {children}
    </m.div>
  );
}

/** Barra de progresso que "enche" ao aparecer (scaleX, sem layout). */
export function ProgressFill({ value, className }: { value: number; className?: string }) {
  const v = Math.min(Math.max(value, 0), 1);
  return (
    <m.div
      className={className}
      style={{ originX: 0 }}
      initial={{ scaleX: 0 }}
      whileInView={{ scaleX: v }}
      viewport={{ once: true }}
      transition={{ duration: 1.1, ease: EASE, delay: 0.2 }}
    />
  );
}
