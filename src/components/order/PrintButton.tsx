"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/primitives";

/** Botão "Baixar": abre a impressão do navegador (salvar como PDF no celular). */
export function PrintButton({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <Button type="button" variant="ghost" size="lg" className={className} onClick={() => window.print()}>
      {children}
    </Button>
  );
}
