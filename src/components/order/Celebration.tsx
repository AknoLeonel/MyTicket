"use client";

import { motion } from "motion/react";
import { useReducedMotionSafe } from "@/components/ui/useReducedMotionSafe";
import { useEffect, useRef } from "react";
import { Sparkle } from "@/components/ui/primitives";

const COLORS = ["#ff5fc8", "#ff9bdc", "#a774ff", "#d6c2ff", "#fff6fd", "#ffd166"];
const COUNT = 28;

/** Pseudo-aleatório determinístico (mesmo resultado no servidor e no cliente). */
function rand(i: number, salt: number) {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

const PIECES = Array.from({ length: COUNT }, (_, i) => ({
  x: (rand(i, 1) - 0.5) * 340,
  y: -(120 + rand(i, 2) * 180),
  rotate: (rand(i, 3) - 0.5) * 540,
  delay: rand(i, 4) * 0.25,
  size: 6 + Math.round(rand(i, 5) * 8),
  color: COLORS[i % COLORS.length],
  shape: i % 3, // 0 = confete retangular, 1 = círculo, 2 = estrela
}));

/**
 * Cabeçalho de comemoração do pagamento aprovado: explosão de confetes
 * (só transform/opacity) + selo. Sem animação se prefers-reduced-motion.
 * Move o foco para o título para anunciar a confirmação.
 */
export function Celebration({ title, subtitle }: { title: string; subtitle: string }) {
  const reduce = useReducedMotionSafe();
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <div className="relative grid place-items-center pt-6 text-center">
      {!reduce ? (
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-16 size-0">
          {PIECES.map((p, i) => (
            <motion.span
              key={i}
              className="absolute left-0 top-0 block will-change-transform"
              initial={{ x: 0, y: 0, opacity: 1, rotate: 0, scale: 0.4 }}
              animate={{
                x: [0, p.x * 0.7, p.x],
                y: [0, p.y, p.y + 260],
                rotate: p.rotate,
                opacity: [1, 1, 0],
                scale: 1,
              }}
              transition={{ duration: 1.9, delay: p.delay, ease: "easeOut", times: [0, 0.4, 1] }}
            >
              {p.shape === 2 ? (
                <span className="block" style={{ color: p.color, width: p.size + 6, height: p.size + 6 }}>
                  <Sparkle className="size-full" />
                </span>
              ) : (
                <span
                  className="block"
                  style={{
                    width: p.size,
                    height: p.shape === 0 ? p.size * 0.45 : p.size,
                    borderRadius: p.shape === 1 ? 999 : 2,
                    background: p.color,
                  }}
                />
              )}
            </motion.span>
          ))}
        </div>
      ) : null}

      <motion.div
        initial={reduce ? false : { scale: 0.3, rotate: -20, opacity: 0 }}
        animate={{ scale: 1, rotate: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 240, damping: 14 }}
        className="relative grid size-28 place-items-center rounded-full bg-success text-night shadow-[0_20px_60px_-15px_rgb(62_230_168/0.7)]"
      >
        {/* Selo estilo "UGC" com texto circular */}
        <svg viewBox="0 0 120 120" className="absolute inset-0 size-full motion-safe:animate-[spin_18s_linear_infinite]" aria-hidden>
          <defs>
            <path id="seal-circle" d="M60 60m-46 0a46 46 0 1 1 92 0a46 46 0 1 1 -92 0" />
          </defs>
          {/* textLength = circunferência (2π·46 ≈ 289) → o texto fecha o círculo sem sobrepor */}
          <text className="fill-night font-display text-[9px] font-bold uppercase">
            <textPath href="#seal-circle" textLength={287} lengthAdjust="spacing">
              pago • confirmado • pago • confirmado •
            </textPath>
          </text>
        </svg>
        <svg viewBox="0 0 24 24" className="size-10" fill="none" stroke="currentColor" strokeWidth={3} aria-hidden>
          <motion.path
            d="M5 12.5 10 17 19 7"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={reduce ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ delay: 0.25, duration: 0.45 }}
          />
        </svg>
      </motion.div>

      <motion.div
        initial={reduce ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="mt-5"
      >
        <p className="font-script text-2xl text-pink-soft">é festa!</p>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="font-display text-3xl font-black uppercase leading-none tracking-tight focus:outline-none sm:text-4xl"
        >
          {title}
        </h1>
        <p className="mt-2 text-sm text-lilac sm:text-base">{subtitle}</p>
      </motion.div>
    </div>
  );
}
