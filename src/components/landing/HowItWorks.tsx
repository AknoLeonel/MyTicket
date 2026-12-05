import { EVENT } from "@/config/event";
import { hasInfinitePay } from "@/lib/env";
import { Container, Squiggle } from "@/components/ui/primitives";
import { Reveal } from "./motion";
import { SectionHeading } from "./SectionHeading";

const STEPS = [
  {
    title: "Escolha",
    text: `Selecione quantos ingressos quer (até ${EVENT.maxPerOrder} por pedido) e preencha seus dados.`,
    Icon: TicketsIcon,
  },
  {
    title: hasInfinitePay() ? "Pague no PIX ou cartão" : "Pague no PIX",
    text: hasInfinitePay()
      ? `Pague na página segura da InfinitePay, com PIX ou cartão. A reserva fica segura por ${EVENT.reservationMinutes} minutos.`
      : `Copie o código ou leia o QR do PIX no app do seu banco. A reserva fica segura por ${EVENT.reservationMinutes} minutos.`,
    Icon: PixIcon,
  },
  {
    title: "Receba o QR Code e entre",
    text: "Pagamento confirmado, seu ingresso com QR Code aparece na hora e chega no seu e-mail. É só mostrar na portaria.",
    Icon: QrIcon,
  },
] as const;

export function HowItWorks() {
  return (
    <section id="como-funciona" aria-labelledby="como-funciona-title" className="relative scroll-mt-16 overflow-hidden bg-grape/60 py-20 sm:py-28">
      <Squiggle className="absolute -right-10 top-10 w-64 rotate-12 text-white/10" strokeWidth={10} />
      <Container>
        <SectionHeading id="como-funciona-title" kicker="rapidinho, pelo celular" title="Como funciona" />
        <ol className="mt-10 grid gap-5 md:grid-cols-3">
          {STEPS.map(({ title, text, Icon }, i) => (
            <li key={title}>
              <Reveal delay={i * 0.1} className="h-full">
                <div className="relative h-full rounded-(--radius-card) bg-night/60 p-6 ring-1 ring-white/10">
                  <div className="flex items-center gap-4">
                    <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-pink text-night shadow-pink">
                      <Icon />
                    </span>
                    <span aria-hidden className="font-display text-5xl font-black text-white/10">
                      0{i + 1}
                    </span>
                  </div>
                  <h3 className="mt-5 font-display text-xl font-black uppercase tracking-tight text-cream">
                    <span className="sr-only">Passo {i + 1}: </span>
                    {title}
                  </h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-lilac">{text}</p>
                </div>
              </Reveal>
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}

function TicketsIcon() {
  return (
    <svg viewBox="0 0 32 32" className="size-8" fill="none" stroke="currentColor" strokeWidth={2.4} aria-hidden>
      <path
        d="M5 10a2 2 0 0 1 2-2h18a2 2 0 0 1 2 2v3a3 3 0 0 0 0 6v3a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-3a3 3 0 0 0 0-6v-3Z"
        strokeLinejoin="round"
      />
      <path d="M19 8v16" strokeDasharray="2.5 2.5" />
      <path d="M10 14.5h5M10 18h3" strokeLinecap="round" />
    </svg>
  );
}

function PixIcon() {
  // Losango estilizado (não é o logotipo oficial do PIX).
  return (
    <svg viewBox="0 0 32 32" className="size-8" fill="none" stroke="currentColor" strokeWidth={2.4} aria-hidden>
      <path d="m16 4 5.5 5.5M16 4l-5.5 5.5M16 28l5.5-5.5M16 28l-5.5-5.5" strokeLinecap="round" />
      <path
        d="M4 16l5-5h2.5a3 3 0 0 1 2.1.9L16 14.3l2.4-2.4a3 3 0 0 1 2.1-.9H23l5 5-5 5h-2.5a3 3 0 0 1-2.1-.9L16 17.7l-2.4 2.4a3 3 0 0 1-2.1.9H9l-5-5Z"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function QrIcon() {
  return (
    <svg viewBox="0 0 32 32" className="size-8" fill="none" stroke="currentColor" strokeWidth={2.4} aria-hidden>
      <rect x="5" y="5" width="8" height="8" rx="1.5" />
      <rect x="19" y="5" width="8" height="8" rx="1.5" />
      <rect x="5" y="19" width="8" height="8" rx="1.5" />
      <path d="M19 19h3v3h-3zM24 24h3v3h-3zM24 19h3M19 27h2" strokeLinejoin="round" />
    </svg>
  );
}
