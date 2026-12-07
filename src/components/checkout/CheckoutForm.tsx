"use client";

import { AnimatePresence, motion } from "motion/react";
import { useReducedMotionSafe } from "@/components/ui/useReducedMotionSafe";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { EVENT } from "@/config/event";
import { formatBRLShort, isValidCpf, maskCpf, maskPhone, onlyDigits } from "@/lib/format";
import { priceOrder } from "@/lib/pricing";
import type { Availability } from "@/lib/types";
import { Button, ButtonLink, Card, cn, Pill, Sparkle } from "@/components/ui/primitives";
import { AnimatedPrice } from "./AnimatedPrice";
import { Field } from "./Field";
import { PixIcon } from "./PixIcon";
import { isLastOnes } from "@/components/landing/lot-status";

type FieldName = "name" | "email" | "phone" | "cpf" | "terms";
type Errors = Partial<Record<FieldName, string>>;

const FORM_ID = "checkout-form";
const FIELD_ORDER: FieldName[] = ["name", "email", "phone", "cpf", "terms"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validate(values: { name: string; email: string; phone: string; cpf: string; terms: boolean }): Errors {
  const e: Errors = {};
  const name = values.name.trim().replace(/\s+/g, " ");
  if (name.length < 3 || !name.includes(" ")) e.name = "Informe nome e sobrenome.";
  if (!EMAIL_RE.test(values.email.trim())) e.email = "Informe um e-mail válido.";
  const phone = onlyDigits(values.phone);
  if (phone.length < 10 || phone.length > 11) e.phone = "Informe o WhatsApp com DDD.";
  if (!isValidCpf(values.cpf)) e.cpf = "CPF inválido. Confira os números.";
  if (!values.terms) e.terms = "Você precisa aceitar os termos para continuar.";
  return e;
}

/** "2 × R$ 25 + 3 × R$ 35" */
function describeLines(lines: { quantity: number; unitPriceCents: number }[]) {
  return lines.map((l) => `${l.quantity} × ${formatBRLShort(l.unitPriceCents)}`).join(" + ");
}

export function CheckoutForm({
  initialAvailability,
  salesEnabled,
  hostedCheckout = false,
}: {
  initialAvailability: Availability;
  salesEnabled: boolean;
  /** true = paga na página da InfinitePay (PIX ou cartão) em vez do QR no site. */
  hostedCheckout?: boolean;
}) {
  const router = useRouter();
  const reduce = useReducedMotionSafe();
  const [availability, setAvailability] = useState(initialAvailability);
  const [qty, setQty] = useState(1);
  const [values, setValues] = useState({ name: "", email: "", phone: "", cpf: "", terms: false });
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({});
  const [serverErrors, setServerErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [salesOpen, setSalesOpen] = useState(salesEnabled);

  const alertRef = useRef<HTMLDivElement>(null);

  const maxQty = Math.max(0, Math.min(EVENT.maxPerOrder, availability.remaining));
  const quantity = Math.min(Math.max(1, qty), Math.max(1, maxQty));
  const taken = availability.sold + availability.reserved;
  // Consumo real por lote (mesma regra do servidor); "taken" é fallback.
  const usage = availability.usedByLot ?? taken;
  // Precifica com o relógio do SERVIDOR (availability.asOf): mesmo resultado no SSR e
  // na hidratação, e o mesmo preço que o servidor vai cobrar (celular com data errada não afeta).
  const asOf = availability.asOf;
  const quote = useMemo(
    () => priceOrder(usage, quantity, EVENT.lots, { now: asOf ? Date.parse(asOf) : undefined }),
    [usage, quantity, asOf],
  );
  const soldOut = availability.soldOut || maxQty === 0;

  const clientErrors = validate(values);
  // Erro visível = erro do servidor (até o usuário editar) ou erro local de campo já tocado.
  const visibleError = (f: FieldName) => serverErrors[f] ?? (touched[f] ? clientErrors[f] : undefined);

  const update = <K extends keyof typeof values>(key: K, value: (typeof values)[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    setServerErrors((s) => ({ ...s, [key]: undefined }));
  };

  const refreshAvailability = useCallback(async (): Promise<Availability | null> => {
    try {
      const res = await fetch("/api/availability", { cache: "no-store" });
      if (!res.ok) return null;
      const fresh = (await res.json()) as Availability;
      setAvailability(fresh);
      return fresh;
    } catch {
      return null; /* mantém o último valor conhecido */
    }
  }, []);

  // Preço muda por DATA (19/12, 26/12, fim das vendas): quem deixa o checkout aberto
  // na virada recebe o preço novo na hora, e também ao voltar para a aba.
  useEffect(() => {
    const base = Date.parse(availability.asOf);
    if (Number.isNaN(base)) return;
    const boundaries = EVENT.lots
      .flatMap((l) => [l.startsAt, l.endsAt])
      .filter((d): d is string => Boolean(d))
      .map((d) => Date.parse(d))
      .filter((t) => t > base)
      .sort((a, b) => a - b);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshAvailability();
    };
    document.addEventListener("visibilitychange", onVisible);
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (boundaries.length > 0) {
      // Relógio do aparelho pode divergir: agenda pelo intervalo relativo ao servidor.
      const delay = boundaries[0] - base + 1500;
      if (delay < 2_147_000_000) timer = setTimeout(() => void refreshAvailability(), delay);
    }
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      if (timer) clearTimeout(timer);
    };
  }, [availability.asOf, refreshAvailability]);

  function focusFirst(errors: Errors) {
    const first = FIELD_ORDER.find((f) => errors[f]);
    // ids dos inputs = nome do campo
    if (first) document.getElementById(first)?.focus();
  }

  function showFormError(msg: string) {
    setFormError(msg);
    // Leva o foco ao alerta para leitores de tela e para o usuário ver no celular.
    requestAnimationFrame(() => alertRef.current?.focus());
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting || soldOut || !salesOpen) return;
    setFormError(null);
    setTouched({ name: true, email: true, phone: true, cpf: true, terms: true });
    const errors = validate(values);
    if (Object.keys(errors).length > 0) {
      focusFirst(errors);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: values.name.trim().replace(/\s+/g, " "),
          email: values.email.trim().toLowerCase(),
          phone: onlyDigits(values.phone),
          cpf: onlyDigits(values.cpf),
          quantity,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        orderId?: string;
        checkoutUrl?: string;
        error?: string;
        fields?: Record<string, string>;
        remaining?: number;
      };

      if (res.status === 201 && data.orderId) {
        if (data.checkoutUrl?.startsWith("https://")) {
          window.location.assign(data.checkoutUrl); // página de pagamento da InfinitePay
          return;
        }
        router.push(`/pedido/${data.orderId}`);
        return; // mantém "submitting" até a navegação concluir
      }

      if (res.status === 400 && data.fields) {
        const fieldErrors: Errors = {};
        for (const [k, v] of Object.entries(data.fields)) {
          if ((FIELD_ORDER as string[]).includes(k)) fieldErrors[k as FieldName] = v;
        }
        setServerErrors(fieldErrors);
        if (Object.keys(fieldErrors).length > 0) focusFirst(fieldErrors);
        else showFormError("Confira os dados informados e tente novamente.");
      } else if (res.status === 409 && data.error === "pending_exists") {
        // Já existe um pedido aguardando PIX para este CPF/e-mail.
        if (data.orderId) {
          router.push(`/pedido/${data.orderId}`);
          return;
        }
        showFormError(
          `Já existe um pedido aguardando pagamento para este CPF ou e-mail. Conclua o pagamento dele ou aguarde até ${EVENT.reservationMinutes} min para ele expirar.`,
        );
      } else if (res.status === 409) {
        const fresh = await refreshAvailability();
        if (fresh?.salesClosed) {
          showFormError("As vendas online foram encerradas.");
        } else if (fresh?.currentLot && fresh.currentLot.priceCents !== availability.currentLot?.priceCents) {
          showFormError(`O preço mudou para ${formatBRLShort(fresh.currentLot.priceCents)} por ingresso. Confira o novo total e tente de novo.`);
        } else if (data.error === "sold_out" || data.remaining === 0) {
          showFormError("Poxa! Os ingressos acabaram enquanto você comprava.");
        } else {
          const r = data.remaining ?? 0;
          setQty(Math.max(1, Math.min(r, EVENT.maxPerOrder)));
          showFormError(
            `Só ${r === 1 ? "resta 1 ingresso" : `restam ${r} ingressos`} disponíveis. Ajustamos a quantidade para você.`,
          );
        }
      } else if (res.status === 503) {
        setSalesOpen(false);
        showFormError("As vendas estão temporariamente pausadas. Tente novamente em instantes.");
      } else if (res.status === 429) {
        showFormError("Muitas tentativas seguidas. Aguarde um minuto e tente de novo.");
      } else {
        showFormError(
          data.error === "payment_failed"
            ? hostedCheckout
              ? "Não conseguimos abrir o pagamento agora. Tente novamente em instantes."
              : "Não conseguimos gerar o PIX agora. Tente novamente em instantes."
            : "Não foi possível criar seu pedido agora. Tente novamente.",
        );
      }
    } catch {
      showFormError("Sem conexão com o servidor. Verifique sua internet e tente novamente.");
    }
    setSubmitting(false);
  }

  if (soldOut) {
    return (
      <Card className="text-center">
        <Sparkle className="mx-auto size-8 text-pink" />
        <h2 className="mt-3 font-display text-2xl font-black uppercase">
          {availability.salesClosed ? "Vendas encerradas" : "Esgotado!"}
        </h2>
        <p className="mt-2 text-lilac">
          {availability.salesClosed
            ? `As vendas online do ${EVENT.name} foram encerradas.`
            : `Todos os ingressos do ${EVENT.name} foram vendidos. Fale com a organização no WhatsApp — se abrir mais vagas, avisamos.`}
        </p>
        <ButtonLink href="/" variant="ghost" className="mt-6">
          Voltar para o início
        </ButtonLink>
      </Card>
    );
  }

  const payLabel = hostedCheckout
    ? submitting
      ? "Abrindo pagamento…"
      : "Ir para o pagamento"
    : submitting
      ? "Gerando PIX…"
      : "Pagar com PIX";
  const lotDef = EVENT.lots.find((l) => l.id === availability.currentLot?.id);
  const lotNotice =
    availability.currentLot?.limited &&
    availability.nextLot &&
    isLastOnes(availability.currentLot.remainingInLot, lotDef?.quantity)
      ? `Últimos ingressos a ${formatBRLShort(availability.currentLot.priceCents)}! Depois, ${formatBRLShort(availability.nextLot.priceCents)}.`
      : availability.currentLot && availability.remaining <= 20
        ? `Últimos ${availability.remaining} ingressos!`
        : null;

  return (
    <>
      <form id={FORM_ID} noValidate onSubmit={onSubmit} className="grid gap-5" aria-describedby="form-alert">
        {/* Alerta geral (erros de servidor, esgotado, etc.) */}
        <div
          id="form-alert"
          ref={alertRef}
          tabIndex={-1}
          role="alert"
          aria-live="assertive"
          className="focus:outline-none"
        >
          <AnimatePresence initial={false}>
            {formError ? (
              <motion.div
                key={formError}
                initial={reduce ? false : { opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="rounded-2xl bg-danger/15 px-4 py-3 text-sm font-semibold text-cream ring-1 ring-danger/50"
              >
                {formError}
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>

        {!salesOpen ? (
          <div className="rounded-2xl bg-warning/15 px-4 py-3 text-sm text-cream ring-1 ring-warning/40">
            As vendas online estão pausadas no momento. Volte em breve!
          </div>
        ) : null}

        {/* Passo 1: quantidade */}
        <Card className="grid gap-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <StepLabel n={1}>Quantidade</StepLabel>
              <p className="mt-1 text-sm text-lilac">
                {availability.currentLot ? (
                  <>
                    {availability.currentLot.name} · {formatBRLShort(availability.currentLot.priceCents)} cada
                  </>
                ) : null}
              </p>
            </div>
            <Stepper
              value={quantity}
              min={1}
              max={maxQty}
              onChange={(n) => setQty(n)}
              disabled={submitting}
            />
          </div>
          {lotNotice ? <Pill className="w-fit bg-pink/20 text-pink-soft ring-pink/40">{lotNotice}</Pill> : null}
          <p className="text-xs text-lilac/80">
            Máximo de {EVENT.maxPerOrder} ingressos por pedido. Cada ingresso tem um QR Code próprio.
          </p>
        </Card>

        {/* Passo 2: dados */}
        <Card className="grid gap-4">
          <StepLabel n={2}>Seus dados</StepLabel>
          <Field
            id="name"
            name="name"
            label="Nome completo"
            autoComplete="name"
            autoCapitalize="words"
            enterKeyHint="next"
            placeholder="Como no seu documento"
            value={values.name}
            onChange={(e) => update("name", e.target.value)}
            onBlur={() => setTouched((t) => ({ ...t, name: true }))}
            error={visibleError("name")}
            maxLength={80}
            required
          />
          <Field
            id="email"
            name="email"
            type="email"
            label="E-mail"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="next"
            placeholder="voce@email.com"
            hint="Seus ingressos chegam neste e-mail."
            value={values.email}
            onChange={(e) => update("email", e.target.value)}
            onBlur={() => setTouched((t) => ({ ...t, email: true }))}
            error={visibleError("email")}
            maxLength={254}
            required
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="phone"
              name="phone"
              type="tel"
              label="WhatsApp"
              inputMode="tel"
              autoComplete="tel-national"
              enterKeyHint="next"
              placeholder="(77) 99999-9999"
              value={values.phone}
              onChange={(e) => update("phone", maskPhone(e.target.value))}
              onBlur={() => setTouched((t) => ({ ...t, phone: true }))}
              error={visibleError("phone")}
              required
            />
            <Field
              id="cpf"
              name="cpf"
              label="CPF"
              inputMode="numeric"
              autoComplete="off"
              enterKeyHint="done"
              placeholder="000.000.000-00"
              hint="Usado para recuperar seus ingressos."
              value={values.cpf}
              onChange={(e) => update("cpf", maskCpf(e.target.value))}
              onBlur={() => setTouched((t) => ({ ...t, cpf: true }))}
              error={visibleError("cpf")}
              required
            />
          </div>

          <div className="grid gap-1.5">
            <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm text-lilac">
              <input
                id="terms"
                type="checkbox"
                name="terms"
                checked={values.terms}
                onChange={(e) => {
                  update("terms", e.target.checked);
                  setTouched((t) => ({ ...t, terms: true }));
                }}
                aria-invalid={visibleError("terms") ? true : undefined}
                aria-describedby={visibleError("terms") ? "terms-error" : undefined}
                className="mt-0.5 size-5 shrink-0 accent-pink"
              />
              <span>
                Li e aceito os termos de compra: cada QR Code vale uma única entrada, sem reembolso após o pagamento
                (exceto cancelamento do evento), entrada mediante QR Code válido e documento com foto (idade). Classificação{" "}
                {EVENT.minAge}+.
              </span>
            </label>
            {visibleError("terms") ? (
              <p id="terms-error" className="text-xs font-semibold text-danger">
                {visibleError("terms")}
              </p>
            ) : null}
          </div>
        </Card>

        {/* Resumo no desktop (no celular fica a barra fixa abaixo) */}
        <Card className="hidden gap-4 lg:grid">
          <StepLabel n={3}>Pagamento</StepLabel>
          <PriceBreakdown lines={quote?.lines ?? []} totalCents={quote?.totalCents ?? 0} />
          <Button type="submit" size="lg" disabled={submitting || !salesOpen} aria-busy={submitting}>
            {submitting ? <Spinner /> : <PixIcon />}
            {payLabel}
          </Button>
          <p className="text-center text-xs text-lilac/80">
            {hostedCheckout
              ? "PIX ou cartão, na página segura da InfinitePay."
              : "Pagamento instantâneo via PIX."}{" "}
            Reserva válida por {EVENT.reservationMinutes} minutos.
          </p>
        </Card>
      </form>

      {/* Barra fixa no celular: total + botão de pagar sempre ao alcance do polegar */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-night/90 px-4 pt-3 backdrop-blur-xl safe-bottom lg:hidden">
        <div className="mx-auto flex max-w-xl items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs text-lilac">
              {quantity} {quantity === 1 ? "ingresso" : "ingressos"}
              {quote && quote.lines.length > 1 ? ` · ${describeLines(quote.lines)}` : ""}
            </p>
            <AnimatedPrice cents={quote?.totalCents ?? 0} className="font-display text-xl font-black" />
          </div>
          <Button
            type="submit"
            form={FORM_ID}
            size="lg"
            className="shrink-0 px-6"
            disabled={submitting || !salesOpen}
            aria-busy={submitting}
          >
            {submitting ? <Spinner /> : <PixIcon />}
            {payLabel}
          </Button>
        </div>
      </div>
    </>
  );
}

function StepLabel({ n, children }: { n: number; children: ReactNode }) {
  return (
    <h2 className="flex items-center gap-2.5 font-display text-base font-bold uppercase tracking-tight">
      <span className="grid size-7 place-items-center rounded-full bg-pink text-xs font-black text-night">{n}</span>
      {children}
    </h2>
  );
}

function Stepper({
  value,
  min,
  max,
  onChange,
  disabled,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
  disabled?: boolean;
}) {
  const reduce = useReducedMotionSafe();
  const btn =
    "grid size-11 place-items-center rounded-full bg-white/10 text-xl font-bold text-cream ring-1 ring-white/15 transition-[transform,background-color] active:scale-90 hover:bg-white/15 disabled:opacity-35 disabled:pointer-events-none";
  return (
    <div className="flex items-center gap-1 rounded-full bg-night/60 p-1 ring-1 ring-white/10" role="group" aria-label="Quantidade de ingressos">
      <button
        type="button"
        className={btn}
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={disabled || value <= min}
        aria-label="Diminuir quantidade"
      >
        −
      </button>
      <output aria-live="polite" className="relative grid w-10 place-items-center overflow-hidden font-display text-xl font-black">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={value}
            initial={reduce ? false : { y: 14, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={reduce ? { opacity: 0 } : { y: -14, opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            {value}
          </motion.span>
        </AnimatePresence>
      </output>
      <button
        type="button"
        className={cn(btn, "bg-pink text-night hover:bg-pink-soft")}
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={disabled || value >= max}
        aria-label="Aumentar quantidade"
      >
        +
      </button>
    </div>
  );
}

/** Detalhamento por lote — mostra a divisão quando o pedido cruza a virada de lote. */
export function PriceBreakdown({
  lines,
  totalCents,
}: {
  lines: { lotId: string; lotName: string; quantity: number; unitPriceCents: number }[];
  totalCents: number;
}) {
  const reduce = useReducedMotionSafe();
  return (
    <div className="grid gap-2" aria-live="polite">
      <ul className="grid gap-1.5 text-sm">
        <AnimatePresence initial={false}>
          {lines.map((l) => (
            <motion.li
              key={l.lotId}
              layout={!reduce}
              initial={reduce ? false : { opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0 }}
              className="flex items-center justify-between gap-3 text-lilac"
            >
              <span>
                {l.quantity} × {l.lotName}{" "}
                <span className="text-lilac/70">({formatBRLShort(l.unitPriceCents)})</span>
              </span>
              <span className="tabular-nums text-cream">{formatBRLShort(l.unitPriceCents * l.quantity)}</span>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      {lines.length > 1 ? (
        <p className="text-xs text-pink-soft">
          Seu pedido cruza a virada de lote: {describeLines(lines)}.
        </p>
      ) : null}
      <div className="mt-1 flex items-end justify-between border-t border-dashed border-white/15 pt-3">
        <span className="text-sm font-semibold">Total</span>
        <AnimatedPrice cents={totalCents} className="font-display text-2xl font-black tabular-nums" />
      </div>
    </div>
  );
}

function Spinner() {
  return <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-night/30 border-t-night" />;
}
