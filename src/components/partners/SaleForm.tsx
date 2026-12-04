"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field } from "@/components/checkout/Field";
import { Button, buttonClass, cn } from "@/components/ui/primitives";
import { formatBRL, maskPhone, onlyDigits } from "@/lib/format";
import { ticketMessage, whatsappHref } from "./links";

type Done = { orderId: string; code: string; totalCents: number; quantity: number; buyerName: string; phone: string };

/**
 * Formulário de venda do revendedor (ou de cortesia do patrocinador).
 * O preço vem do servidor; se a tabela virar entre abrir a tela e confirmar,
 * a API recusa (price_changed) e a tela atualiza o preço.
 */
export function SaleForm({
  token,
  unitPriceCents,
  remaining,
  maxPerSale,
  cortesia,
}: {
  token: string;
  unitPriceCents: number;
  remaining: number;
  maxPerSale: number;
  cortesia: boolean;
}) {
  const router = useRouter();
  const max = Math.max(0, Math.min(remaining, maxPerSale));
  const [quantity, setQuantity] = useState(1);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [price, setPrice] = useState(unitPriceCents);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);

  const qty = Math.min(quantity, Math.max(1, max));
  const total = price * qty;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrors({});
    try {
      const res = await fetch("/api/revenda/venda", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, buyerName: name, buyerPhone: phone, quantity: qty, expectedUnitPriceCents: price }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 201) {
        setDone({ orderId: data.orderId, code: data.code, totalCents: data.totalCents, quantity: qty, buyerName: name.trim(), phone: onlyDigits(phone) });
        setName("");
        setPhone("");
        setQuantity(1);
        router.refresh();
        return;
      }
      if (data.error === "validation") setErrors(data.fields ?? {});
      else if (data.error === "price_changed") {
        setPrice(data.unitPriceCents);
        setErrors({ form: `O preço mudou para ${formatBRL(data.unitPriceCents)} (${data.lotName}). Confira o total e confirme de novo.` });
      } else if (data.error === "quota_exceeded") {
        setErrors({ form: `Você só tem ${data.remaining} ingresso(s) disponível(is).` });
        router.refresh();
      } else if (data.error === "sales_closed") setErrors({ form: "As vendas estão encerradas." });
      else if (data.error === "inactive") setErrors({ form: "Seu acesso foi desativado. Fale com a organização." });
      else if (data.error === "rate_limited") setErrors({ form: "Muitas vendas seguidas. Espere um pouco e tente de novo." });
      else setErrors({ form: "Não foi possível registrar. Confira a internet e tente de novo." });
    } catch {
      setErrors({ form: "Sem conexão. Confira a internet e tente de novo." });
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    const url = `${window.location.origin}/pedido/${done.orderId}`;
    return (
      <div className="grid gap-4 rounded-(--radius-card) bg-success/10 p-5 ring-1 ring-success/40" role="status">
        <div>
          <p className="font-display text-xl font-black uppercase text-success">
            {cortesia ? "Cortesia emitida!" : "Venda registrada!"}
          </p>
          <p className="mt-1 text-sm text-cream">
            {done.quantity} ingresso(s) para <strong>{done.buyerName}</strong>
            {cortesia ? "" : ` · receba ${formatBRL(done.totalCents)} em dinheiro`} · pedido{" "}
            <span className="font-mono">{done.code}</span>
          </p>
        </div>
        <a
          href={whatsappHref(ticketMessage(url, done.quantity), done.phone)}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClass("primary", "lg", "w-full")}
        >
          Enviar ingressos no WhatsApp
        </a>
        <a href={`/pedido/${done.orderId}`} target="_blank" rel="noopener" className={buttonClass("ghost", "lg", "w-full")}>
          Mostrar QR Code na tela
        </a>
        <button type="button" onClick={() => setDone(null)} className={buttonClass("violet", "md", "w-full")}>
          {cortesia ? "Emitir outra cortesia" : "Nova venda"}
        </button>
      </div>
    );
  }

  if (max === 0) {
    return (
      <p className="rounded-(--radius-card) bg-warning/10 p-5 text-sm font-semibold text-warning ring-1 ring-warning/30">
        Seus ingressos acabaram. Fale com a organização se precisar de mais.
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <Field
        id="buyerName"
        label="Nome de quem vai entrar"
        autoComplete="off"
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={errors.buyerName}
        maxLength={80}
        required
      />
      <Field
        id="buyerPhone"
        label="WhatsApp do comprador (opcional)"
        hint="Para enviar o ingresso direto para ele."
        inputMode="tel"
        autoComplete="off"
        value={maskPhone(phone)}
        onChange={(e) => setPhone(onlyDigits(e.target.value).slice(0, 11))}
        error={errors.buyerPhone}
      />

      <div className="grid gap-1.5">
        <span className="text-sm font-semibold text-cream" id="qty-label">
          Quantidade
        </span>
        <div className="flex items-center gap-3" role="group" aria-labelledby="qty-label">
          <button
            type="button"
            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            disabled={qty <= 1}
            className={buttonClass("ghost", "lg", "w-14 px-0 text-2xl")}
            aria-label="Menos um"
          >
            −
          </button>
          <output className="min-w-12 text-center font-display text-3xl font-black tabular-nums" aria-live="polite">
            {qty}
          </output>
          <button
            type="button"
            onClick={() => setQuantity((q) => Math.min(max, q + 1))}
            disabled={qty >= max}
            className={buttonClass("ghost", "lg", "w-14 px-0 text-2xl")}
            aria-label="Mais um"
          >
            +
          </button>
          {!cortesia && (
            <p className="ml-auto text-right text-sm text-lilac">
              Total
              <span className="block font-display text-2xl font-black text-cream tabular-nums">{formatBRL(total)}</span>
            </p>
          )}
        </div>
      </div>

      {errors.form && (
        <p role="alert" className="rounded-2xl bg-danger/15 px-4 py-3 text-sm font-semibold text-danger ring-1 ring-danger/30">
          {errors.form}
        </p>
      )}

      <Button type="submit" size="lg" disabled={busy} className={cn("h-16 w-full text-base")}>
        {busy
          ? "Registrando…"
          : cortesia
            ? `Emitir ${qty} cortesia${qty > 1 ? "s" : ""}`
            : `Recebi ${formatBRL(total)} · emitir ${qty} ingresso${qty > 1 ? "s" : ""}`}
      </Button>
      {!cortesia && (
        <p className="text-center text-xs text-lilac/80">Só confirme depois de receber o dinheiro. O ingresso sai na hora.</p>
      )}
    </form>
  );
}
