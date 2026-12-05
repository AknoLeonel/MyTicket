"use client";

import { formatBRL, formatBRLShort } from "@/lib/format";
import type { LotLine } from "@/lib/types";
import { ButtonLink, Card, Pill, Sparkle, buttonClass } from "@/components/ui/primitives";
import { Countdown, useNow } from "./PixPayment";
import { useOrderStatusPolling } from "./useOrderStatusPolling";

type Props = {
  orderId: string;
  code: string;
  quantity: number;
  lines: LotLine[];
  totalCents: number;
  expiresAt: string;
  checkoutUrl: string;
  /** Voltou da InfinitePay mas o pagamento ainda não foi confirmado. */
  returned: boolean;
};

/**
 * Pedido pendente pago na página da InfinitePay (PIX ou cartão).
 * A tela consulta o status sozinha: assim que o webhook confirmar, os ingressos aparecem.
 */
export function HostedPayment(props: Props) {
  const { orderId, code, quantity, lines, totalCents, expiresAt, checkoutUrl, returned } = props;
  const now = useNow();
  const remainingMs = now === null ? null : new Date(expiresAt).getTime() - now;
  const expired = remainingMs !== null && remainingMs <= 0;

  useOrderStatusPolling(orderId, { enabled: true, intervalMs: expired ? 15000 : 4000 });

  return (
    <div className="mx-auto grid max-w-xl gap-5">
      <Card className="relative overflow-hidden text-center">
        <Sparkle className="absolute right-5 top-5 size-5 text-pink motion-safe:animate-float" />
        <Pill className="bg-pink/20 text-pink-soft ring-pink/40">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full rounded-full bg-pink opacity-75 motion-safe:animate-ping" />
            <span className="relative inline-flex size-2 rounded-full bg-pink" />
          </span>
          {returned ? "Confirmando pagamento" : "Aguardando pagamento"}
        </Pill>

        <p className="mt-4 text-sm text-lilac">Total a pagar</p>
        <p className="font-display text-4xl font-black tracking-tight">{formatBRL(totalCents)}</p>
        <p className="mt-1 text-xs text-lilac">
          {quantity} {quantity === 1 ? "ingresso" : "ingressos"} ·{" "}
          {lines.map((l) => `${l.quantity} × ${formatBRLShort(l.unitPriceCents)}`).join(" + ")}
        </p>

        <Countdown remainingMs={remainingMs} />

        {returned ? (
          <p role="status" className="mt-5 rounded-2xl bg-night/50 p-3 text-sm text-lilac ring-1 ring-white/10">
            Recebemos sua volta da InfinitePay. Assim que o pagamento for confirmado, seus ingressos aparecem aqui
            sozinhos. Isso costuma levar poucos segundos.
          </p>
        ) : null}

        {!expired ? (
          <a href={checkoutUrl} className={buttonClass("primary", "lg", "mt-5 w-full whitespace-nowrap")}>
            {returned ? "Abrir o pagamento de novo" : "Pagar agora"}
          </a>
        ) : (
          <div role="status" className="mt-5 rounded-3xl bg-danger/15 p-5 text-left ring-1 ring-danger/40">
            <p className="font-display font-bold uppercase">O tempo para pagar acabou</p>
            <p className="mt-1 text-sm text-lilac">
              Se você já pagou, aguarde: assim que a confirmação chegar, seus ingressos aparecem aqui.
            </p>
            <ButtonLink href="/checkout" className="mt-4">
              Comprar novamente
            </ButtonLink>
          </div>
        )}

        <p className="mt-3 text-xs text-lilac/80">
          Pagamento processado pela InfinitePay · Pedido <span className="font-mono text-cream">{code}</span>
        </p>
      </Card>

      <p className="text-center text-xs text-lilac/80">
        Pode fechar esta página sem medo: quando o pagamento for aprovado, enviamos os ingressos para o seu e-mail.
      </p>
    </div>
  );
}
