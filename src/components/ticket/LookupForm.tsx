"use client";

import { AnimatePresence, motion } from "motion/react";
import { useReducedMotionSafe } from "@/components/ui/useReducedMotionSafe";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { formatBRL, formatDateTime, isValidCpf, maskCpf, onlyDigits } from "@/lib/format";
import { Button, Card } from "@/components/ui/primitives";
import { Field } from "@/components/checkout/Field";

type FoundOrder = { id: string; code: string; quantity: number; totalCents: number; createdAt: string };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Busca de pedidos pagos por e-mail + CPF (POST /api/tickets/lookup). */
export function LookupForm() {
  const reduce = useReducedMotionSafe();
  const [email, setEmail] = useState("");
  const [cpf, setCpf] = useState("");
  const [errors, setErrors] = useState<{ email?: string; cpf?: string }>({});
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [orders, setOrders] = useState<FoundOrder[] | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const cpfRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLHeadingElement>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const errs: typeof errors = {};
    if (!EMAIL_RE.test(email.trim())) errs.email = "Informe o e-mail usado na compra.";
    if (!isValidCpf(cpf)) errs.cpf = "CPF inválido.";
    setErrors(errs);
    if (errs.email) return emailRef.current?.focus();
    if (errs.cpf) return cpfRef.current?.focus();

    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/tickets/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase(), cpf: onlyDigits(cpf) }),
      });
      if (res.status === 429) {
        setMessage("Muitas buscas seguidas. Aguarde um minuto e tente de novo.");
        setOrders(null);
      } else if (!res.ok) {
        setMessage("Não foi possível buscar agora. Confira os dados e tente novamente.");
        setOrders(null);
      } else {
        const data = (await res.json()) as { orders: FoundOrder[] };
        setOrders(data.orders);
        requestAnimationFrame(() => resultsRef.current?.focus());
      }
    } catch {
      setMessage("Sem conexão. Verifique sua internet.");
    }
    setLoading(false);
  }

  return (
    <div className="grid gap-5">
      <Card>
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <Field
            ref={emailRef}
            id="lookup-email"
            name="email"
            type="email"
            label="E-mail da compra"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="next"
            placeholder="voce@email.com"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setErrors((x) => ({ ...x, email: undefined }));
            }}
            error={errors.email}
          />
          <Field
            ref={cpfRef}
            id="lookup-cpf"
            name="cpf"
            label="CPF"
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="search"
            placeholder="000.000.000-00"
            value={cpf}
            onChange={(e) => {
              setCpf(maskCpf(e.target.value));
              setErrors((x) => ({ ...x, cpf: undefined }));
            }}
            error={errors.cpf}
          />
          <Button type="submit" size="lg" disabled={loading} aria-busy={loading}>
            {loading ? "Buscando…" : "Buscar meus ingressos"}
          </Button>
        </form>
      </Card>

      <div aria-live="polite">
        {message ? (
          <p role="alert" className="rounded-2xl bg-danger/15 px-4 py-3 text-sm font-semibold ring-1 ring-danger/40">
            {message}
          </p>
        ) : null}

        {orders ? (
          <section className="grid gap-3">
            <h2 ref={resultsRef} tabIndex={-1} className="font-display text-base font-bold uppercase focus:outline-none">
              {orders.length === 0
                ? "Nenhum pedido pago encontrado"
                : orders.length === 1
                  ? "1 pedido encontrado"
                  : `${orders.length} pedidos encontrados`}
            </h2>
            {orders.length === 0 ? (
              <p className="text-sm text-lilac">
                Confira se usou o mesmo e-mail e CPF da compra. Pedidos aguardando pagamento ou expirados não
                aparecem aqui.
              </p>
            ) : (
              <ul className="grid gap-3">
                <AnimatePresence initial={!reduce}>
                  {orders.map((o, i) => (
                    <motion.li
                      key={o.id}
                      initial={reduce ? false : { opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: reduce ? 0 : i * 0.06 }}
                    >
                      <Link
                        href={`/pedido/${o.id}`}
                        className="group flex items-center gap-4 rounded-3xl bg-grape/80 p-4 ring-1 ring-white/10 transition-colors hover:bg-plum/70"
                      >
                        <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-pink font-display text-lg font-black text-night">
                          {o.quantity}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-mono text-sm font-bold tracking-wider">{o.code}</p>
                          <p className="text-xs text-lilac">
                            {o.quantity} {o.quantity === 1 ? "ingresso" : "ingressos"} · {formatBRL(o.totalCents)} ·{" "}
                            {formatDateTime(o.createdAt)}
                          </p>
                        </div>
                        <span aria-hidden className="text-xl text-pink transition-transform group-hover:translate-x-1">
                          →
                        </span>
                        <span className="sr-only">Abrir pedido</span>
                      </Link>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            )}
          </section>
        ) : null}
      </div>
    </div>
  );
}
