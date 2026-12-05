import type { ReactNode } from "react";
import Link from "next/link";
import { EVENT } from "@/config/event";
import { formatBRLShort } from "@/lib/format";
import { hasInfinitePay } from "@/lib/env";
import { Container } from "@/components/ui/primitives";
import { SectionHeading } from "./SectionHeading";
import { OpenOnHash } from "./OpenOnHash";

type FaqItem = { id: string; q: string; a: ReactNode };

/**
 * Perguntas frequentes. Os `id`s servem de âncora para o rodapé
 * (/#politica = reembolso, /#termos = termos de compra).
 * TODO(organizador): revisar todas as respostas antes de publicar.
 */
const ITEMS: FaqItem[] = [
  {
    id: "pagamento",
    q: "Como faço o pagamento?",
    a: (
      <>
        {hasInfinitePay() ? (
          <>
            Você paga com <strong>PIX ou cartão de crédito</strong> na página segura da InfinitePay e volta
            automaticamente para o site com o ingresso.
          </>
        ) : (
          <>
            O pagamento é feito via <strong>PIX</strong>. Depois de preencher seus dados, mostramos um QR Code e o
            código copia-e-cola.
          </>
        )}{" "}
        A confirmação costuma sair em segundos. A reserva dos ingressos vale por {EVENT.reservationMinutes} minutos.
      </>
    ),
  },
  {
    id: "recebimento",
    q: "Onde recebo meu ingresso?",
    a: (
      <>
        Assim que o pagamento é confirmado, o ingresso com QR Code aparece na tela e é enviado para o seu e-mail. Você
        também pode recuperar a qualquer momento em{" "}
        <Link href="/meus-ingressos" className="font-bold text-pink underline underline-offset-4">
          Meus ingressos
        </Link>{" "}
        informando seu e-mail e CPF.
      </>
    ),
  },
  {
    id: "meia-entrada",
    q: "Tem meia-entrada?",
    // TODO(organizador): confirmar a política de meia-entrada (Lei 12.933/2013) antes de publicar.
    a: (
      <>
        Os ingressos têm <strong>valor único por lote</strong> ({EVENT.lots.map((l) => `${l.name} ${formatBRLShort(l.priceCents)}`).join(", ")}).
        Em caso de dúvidas sobre benefícios, fale com a organização pelo WhatsApp antes da compra.
      </>
    ),
  },
  {
    id: "transferencia",
    q: "Posso transferir meu ingresso para outra pessoa?",
    a: (
      <>
        Sim. O QR Code é o seu ingresso: quem apresentar o QR válido primeiro entra. Por isso,{" "}
        <strong>não poste nem compartilhe</strong> o QR Code em redes sociais — cada código só passa uma vez na
        portaria.
      </>
    ),
  },
  {
    id: "politica",
    q: "Política de reembolso",
    a: (
      <>
        Pela regra do direito de arrependimento (art. 49 do CDC), você pode pedir o cancelamento em até 7 dias após a
        compra, desde que antes do evento. Se o show for cancelado ou adiado, os valores serão devolvidos integralmente.
        Para solicitar, chame a organização no WhatsApp{" "}
        <a
          href={`https://wa.me/${EVENT.organizer.contacts[0].whatsapp}`}
          target="_blank"
          rel="noopener noreferrer"
          className="font-bold text-pink underline underline-offset-4"
        >
          {EVENT.organizer.contacts[0].display}
        </a>{" "}
        informando o código do pedido.
      </>
    ),
  },
  {
    id: "idade",
    q: "Qual a idade mínima?",
    a: (
      <>
        Evento proibido para menores de <strong>{EVENT.minAge} anos</strong>. Poderá ser solicitado documento oficial
        com foto na entrada.
      </>
    ),
  },
  {
    id: "documento",
    q: "O que preciso levar na entrada?",
    a: (
      <>
        Seu QR Code (no celular ou impresso, com brilho da tela no máximo) e um documento oficial com foto, para
        conferir a idade mínima. O ingresso não é nominal: o nome impresso é o de quem comprou, e qualquer pessoa com
        o QR Code válido pode entrar.
      </>
    ),
  },
  {
    id: "termos",
    q: "Termos de compra",
    a: (
      <>
        Ao comprar você concorda que: os ingressos são válidos somente para {EVENT.name} {EVENT.edition}; cada QR Code
        permite uma única entrada; ingressos adquiridos fora deste site não têm garantia; a organização pode recusar a
        entrada em caso de QR duplicado ou adulterado. Seus dados são usados apenas para emissão e validação dos
        ingressos.
      </>
    ),
  },
];

export function Faq() {
  return (
    <section id="faq" aria-labelledby="faq-title" className="relative scroll-mt-16 py-20 sm:py-28">
      <Container>
        <div className="mx-auto max-w-3xl">
        <SectionHeading id="faq-title" kicker="ficou com dúvida?" title="Perguntas frequentes" />
        <div className="mt-10 space-y-3">
          {ITEMS.map((item) => (
            <details
              key={item.id}
              id={item.id}
              className="group scroll-mt-24 rounded-3xl bg-grape/70 ring-1 ring-white/10 transition-colors open:bg-plum/60 open:ring-pink/40"
            >
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-display text-base font-bold text-cream sm:px-6 sm:text-lg [&::-webkit-details-marker]:hidden">
                {item.q}
                <span
                  aria-hidden
                  className="grid size-8 shrink-0 place-items-center rounded-full bg-pink text-night transition-transform duration-300 group-open:rotate-45"
                >
                  <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={3}>
                    <path d="M12 5v14M5 12h14" strokeLinecap="round" />
                  </svg>
                </span>
              </summary>
              <div className="px-5 pb-5 text-[15px] leading-relaxed text-lilac sm:px-6">{item.a}</div>
            </details>
          ))}
        </div>
        <OpenOnHash />
        </div>
      </Container>
    </section>
  );
}
