"use client";

import { AnimatePresence, motion } from "motion/react";
import type { ComponentProps, Ref } from "react";
import { cn } from "@/components/ui/primitives";

type FieldProps = Omit<ComponentProps<"input">, "id"> & {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  ref?: Ref<HTMLInputElement>;
};

/**
 * Campo de formulário com label, dica e erro inline acessíveis
 * (aria-invalid + aria-describedby). Altura >= 52px para toque confortável.
 */
export function Field({ id, label, hint, error, className, ref, ...input }: FieldProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = `${id}-error`;
  return (
    <div className={cn("grid gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-semibold text-cream">
        {label}
      </label>
      <input
        ref={ref}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : hintId}
        className={cn(
          "h-13 w-full rounded-2xl bg-night/60 px-4 text-base text-cream ring-1 ring-white/15 transition-[box-shadow,background-color] placeholder:text-lilac/50 focus:bg-night/80 focus:outline-none focus:ring-2 focus:ring-pink",
          error && "ring-2 ring-danger focus:ring-danger",
        )}
        {...input}
      />
      {hint && !error ? (
        <p id={hintId} className="text-xs text-lilac/80">
          {hint}
        </p>
      ) : null}
      <AnimatePresence initial={false}>
        {error ? (
          <motion.p
            key="err"
            id={errorId}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="text-xs font-semibold text-danger"
          >
            {error}
          </motion.p>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
