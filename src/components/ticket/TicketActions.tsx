"use client";

import { AnimatePresence, motion } from "motion/react";
import { useReducedMotionSafe } from "@/components/ui/useReducedMotionSafe";
import { useState } from "react";
import { EVENT } from "@/config/event";
import { Button } from "@/components/ui/primitives";
import { icsDataUrl } from "./ics";

/**
 * Ações do ingresso: imprimir/salvar PDF, compartilhar (com aviso de segurança)
 * e adicionar à agenda (.ics gerado no navegador).
 */
export function TicketActions({ showCalendar = true }: { showCalendar?: boolean }) {
  const reduce = useReducedMotionSafe();
  const [warnOpen, setWarnOpen] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  async function share() {
    const url = window.location.href;
    const title = `Meu ingresso — ${EVENT.name} ${EVENT.edition}`;
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        setStatus(null);
      } else {
        await navigator.clipboard.writeText(url);
        setStatus("Link copiado!");
      }
    } catch (err) {
      // AbortError = usuário fechou a janela de compartilhar; não é erro.
      if ((err as Error)?.name !== "AbortError") setStatus("Não foi possível compartilhar. Copie o endereço da página.");
    }
    setWarnOpen(false);
  }

  /** Gera o .ics no clique (DTSTAMP usa a hora atual; gerar no render causaria hydration mismatch). */
  function addToCalendar() {
    const a = document.createElement("a");
    a.href = icsDataUrl(window.location.href);
    a.download = `${EVENT.slug}-${EVENT.edition}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  return (
    <div className="grid gap-3 print:hidden">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Button type="button" onClick={() => window.print()}>
          <PrintIcon />
          Salvar / Imprimir
        </Button>
        <Button type="button" variant="ghost" onClick={() => setWarnOpen((o) => !o)} aria-expanded={warnOpen} aria-controls="share-warning">
          <ShareIcon />
          Compartilhar
        </Button>
        {showCalendar ? (
          <Button type="button" variant="ghost" onClick={addToCalendar}>
            <CalendarIcon />
            Adicionar à agenda
          </Button>
        ) : null}
      </div>

      <AnimatePresence initial={false}>
        {warnOpen ? (
          <motion.div
            id="share-warning"
            key="warn"
            initial={reduce ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="rounded-2xl bg-warning/15 p-4 text-sm text-cream ring-1 ring-warning/40"
          >
            <p className="font-semibold">Atenção: o QR Code é a sua entrada.</p>
            <p className="mt-1 text-lilac">
              Quem tiver este link consegue usar o ingresso. Envie só para quem vai usar este ingresso — nunca
              poste em redes sociais ou grupos.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button type="button" size="sm" onClick={share}>
                Compartilhar mesmo assim
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setWarnOpen(false)}>
                Cancelar
              </Button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
      <p aria-live="polite" className="min-h-5 text-center text-sm text-success">
        {status}
      </p>
    </div>
  );
}

function PrintIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <path d="M6 14h12v7H6z" />
    </svg>
  );
}
function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
    </svg>
  );
}
function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4M16 3v4M12 14v4M10 16h4" strokeLinecap="round" />
    </svg>
  );
}
