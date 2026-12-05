"use client";

import { AnimatePresence, motion } from "motion/react";
import { useReducedMotionSafe } from "@/components/ui/useReducedMotionSafe";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { formatBRL, formatBRLShort } from "@/lib/format";
import type { LotLine } from "@/lib/types";
import { Button, ButtonLink, Card, cn, Pill, Sparkle } from "@/components/ui/primitives";
import { PixIcon } from "@/components/checkout/PixIcon";
import { useOrderStatusPolling } from "./useOrderStatusPolling";

type Props = {
  orderId: string;
  code: string;
  quantity: number;
  lines: LotLine[];
  totalCents: number;
  expiresAt: string;
  pixCode: string | null;
  pixQrBase64: string | null;
  /** Modo demonstração (sem pagamento real): mostra o botão de simular. */
  demo: boolean;
};

const STEPS = [
  "Abra o app do seu banco e entre na área PIX.",
  "Escolha “Pagar com QR Code” e aponte para o código — ou “PIX Copia e Cola” e cole o código.",
  "Confira o valor e o recebedor e confirme o pagamento.",
  "Pronto! Esta tela atualiza sozinha e seus ingressos aparecem aqui.",
];

/** Copia texto com fallback para navegadores sem Clipboard API (ou fora de HTTPS). */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* cai no fallback */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/** Relógio que só começa no cliente (evita divergência de hidratação). */
export function useNow(stepMs = 1000) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, stepMs);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [stepMs]);
  return now;
}

export function PixPayment(props: Props) {
  const { orderId, code, quantity, lines, totalCents, expiresAt, pixCode, pixQrBase64, demo } = props;
  const router = useRouter();
  const reduce = useReducedMotionSafe();
  const now = useNow();
  const [toast, setToast] = useState<string | null>(null);
  const [simulating, setSimulating] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const remainingMs = now === null ? null : new Date(expiresAt).getTime() - now;
  const expired = remainingMs !== null && remainingMs <= 0;

  // Continua consultando mesmo após o prazo (mais devagar): um PIX pago no
  // limite ainda é confirmado e os ingressos são emitidos.
  useOrderStatusPolling(orderId, { enabled: true, intervalMs: expired ? 15000 : 4000 });

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  function showToast(msg: string) {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2200);
  }

  async function onCopy() {
    if (!pixCode) return;
    const ok = await copyText(pixCode);
    showToast(ok ? "Copiado!" : "Não deu para copiar. Selecione o código e copie manualmente.");
  }

  async function simulate() {
    setSimulating(true);
    setSimError(null);
    try {
      const res = await fetch("/api/dev/simulate-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId }),
      });
      if (!res.ok) throw new Error(String(res.status));
      router.refresh();
    } catch {
      setSimError("Não foi possível simular o pagamento.");
      setSimulating(false);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start lg:gap-8">
      {/* Coluna QR */}
      <Card className="relative overflow-hidden text-center">
        <Sparkle className="absolute right-5 top-5 size-5 text-pink motion-safe:animate-float" />
        <Pill className="bg-pink/20 text-pink-soft ring-pink/40">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full rounded-full bg-pink opacity-75 motion-safe:animate-ping" />
            <span className="relative inline-flex size-2 rounded-full bg-pink" />
          </span>
          Aguardando pagamento
        </Pill>

        <p className="mt-4 text-sm text-lilac">Total a pagar</p>
        <p className="font-display text-4xl font-black tracking-tight">{formatBRL(totalCents)}</p>
        <p className="mt-1 text-xs text-lilac">
          {quantity} {quantity === 1 ? "ingresso" : "ingressos"} ·{" "}
          {lines.map((l) => `${l.quantity} × ${formatBRLShort(l.unitPriceCents)}`).join(" + ")}
        </p>

        <Countdown remainingMs={remainingMs} />

        <div className="relative mx-auto mt-5 w-full max-w-[280px]">
          {pixQrBase64 ? (
            <motion.div
              initial={reduce ? false : { scale: 0.92, opacity: 0 }}
              animate={{ scale: 1, opacity: expired ? 0.25 : 1 }}
              transition={{ type: "spring", stiffness: 260, damping: 22 }}
              className="rounded-3xl bg-white p-3 shadow-pink"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- QR PIX em base64 do provedor */}
              <img
                src={`data:image/png;base64,${pixQrBase64}`}
                alt="QR Code PIX para pagamento"
                width={512}
                height={512}
                className="aspect-square w-full [image-rendering:pixelated]"
              />
            </motion.div>
          ) : (
            <div className="grid aspect-square place-items-center rounded-3xl bg-white/5 p-6 text-sm text-lilac ring-1 ring-white/10">
              <div>
                Gerando seu PIX…
                <Button type="button" size="sm" variant="ghost" className="mt-3" onClick={() => router.refresh()}>
                  Atualizar
                </Button>
              </div>
            </div>
          )}
        </div>

        {pixCode ? (
          <div className="mt-5 grid gap-3">
            <Button type="button" size="lg" onClick={onCopy} disabled={expired} className="w-full">
              <CopyIcon />
              Copiar código PIX
            </Button>
            <details className="group text-left">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center gap-1 text-xs font-semibold text-lilac">
                Ver código copia e cola
                <span aria-hidden className="transition-transform group-open:rotate-180">⌄</span>
              </summary>
              <p className="mt-1 break-all rounded-2xl bg-night/60 p-3 font-mono text-[11px] leading-relaxed text-lilac ring-1 ring-white/10 select-all">
                {pixCode}
              </p>
            </details>
          </div>
        ) : null}

        <p className="mt-3 text-xs text-lilac/80">
          Pedido <span className="font-mono text-cream">{code}</span>
        </p>
      </Card>

      {/* Coluna instruções */}
      <div className="grid gap-5">
        <AnimatePresence initial={false}>
          {expired ? (
            <motion.div
              key="expired"
              initial={reduce ? false : { opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-3xl bg-danger/15 p-5 ring-1 ring-danger/40"
              role="status"
            >
              <p className="font-display font-bold uppercase">O tempo para pagar acabou</p>
              <p className="mt-1 text-sm text-lilac">
                Sua reserva expirou e os ingressos voltaram para venda. Se você já pagou, aguarde: assim que o
                banco confirmar, seus ingressos aparecem aqui.
              </p>
              <ButtonLink href="/checkout" className="mt-4">
                Comprar novamente
              </ButtonLink>
            </motion.div>
          ) : null}
        </AnimatePresence>

        <Card>
          <h2 className="flex items-center gap-2 font-display text-base font-bold uppercase">
            <PixIcon className="text-pink" />
            Como pagar
          </h2>
          <ol className="mt-4 grid gap-3">
            {STEPS.map((s, i) => (
              <motion.li
                key={i}
                initial={reduce ? false : { opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: reduce ? 0 : 0.08 * i + 0.15 }}
                className="flex gap-3 text-sm"
              >
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-violet font-display text-xs font-black">
                  {i + 1}
                </span>
                <span className="pt-1 text-lilac">{s}</span>
              </motion.li>
            ))}
          </ol>
          <p className="mt-4 rounded-2xl bg-night/50 p-3 text-xs text-lilac ring-1 ring-white/10">
            Pode fechar esta página sem medo: quando o pagamento for aprovado, enviamos os ingressos para o seu
            e-mail. Guarde o link desta página para voltar quando quiser.
          </p>
        </Card>

        {demo ? (
          <div className="rounded-3xl border-2 border-dashed border-warning/60 bg-warning/10 p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-warning">Modo demonstração</p>
            <p className="mt-1 text-sm text-lilac">
              Nenhum pagamento real é processado neste ambiente. Use o botão abaixo para testar o fluxo.
            </p>
            <Button
              type="button"
              variant="secondary"
              className="mt-3 w-full"
              onClick={simulate}
              disabled={simulating}
              aria-busy={simulating}
            >
              {simulating ? "Aprovando…" : "Modo demonstração: simular pagamento aprovado"}
            </Button>
            {simError ? (
              <p role="alert" className="mt-2 text-xs font-semibold text-danger">
                {simError}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Toast */}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center px-4 safe-bottom">
        <AnimatePresence>
          {toast ? (
            <motion.div
              key={toast}
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: reduce ? 0 : 12 }}
              className="mb-4 rounded-full bg-cream px-5 py-3 text-sm font-bold text-night shadow-pink"
            >
              {toast}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  );
}

export function Countdown({ remainingMs }: { remainingMs: number | null }) {
  const total = remainingMs === null ? null : Math.max(0, Math.floor(remainingMs / 1000));
  const mm = total === null ? "--" : String(Math.floor(total / 60)).padStart(2, "0");
  const ss = total === null ? "--" : String(total % 60).padStart(2, "0");
  const urgent = total !== null && total < 300;
  return (
    <div
      className={cn(
        "mx-auto mt-4 inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm ring-1",
        urgent ? "bg-danger/15 text-cream ring-danger/40" : "bg-night/50 text-lilac ring-white/10",
      )}
    >
      <ClockIcon />
      <span>
        {total === 0 ? "Expirado" : "Expira em"}{" "}
        {/* Não anunciamos cada segundo para leitores de tela (seria ruído). */}
        <span className="font-mono font-bold tabular-nums text-cream" aria-hidden>
          {mm}:{ss}
        </span>
        <span className="sr-only">
          {total === null ? "" : `${Math.ceil(total / 60)} minutos`}
        </span>
      </span>
    </div>
  );
}

function ClockIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" strokeLinecap="round" />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
    </svg>
  );
}
