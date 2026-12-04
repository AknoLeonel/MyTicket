"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Field } from "@/components/checkout/Field";
import { Button, buttonClass, cn } from "@/components/ui/primitives";
import { maskPhone, onlyDigits } from "@/lib/format";

async function post(url: string, body: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: res.ok, data };
  } catch {
    return { ok: false, data: { message: "Sem conexão." } };
  }
}

/** Cadastro de revendedor/patrocinador. */
export function CreatePartnerForm() {
  const router = useRouter();
  const [kind, setKind] = useState<"revendedor" | "patrocinador">("revendedor");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [quota, setQuota] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    const { ok, data } = await post("/api/admin/parceiros", { kind, name, phone, quota });
    setBusy(false);
    if (ok && typeof data.id === "string") {
      router.push(`/admin/parceiros/${data.id}`);
      return;
    }
    setErrors((data.fields as Record<string, string>) ?? { form: "Não foi possível cadastrar." });
  }

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <fieldset className="grid grid-cols-2 gap-2">
        <legend className="mb-1.5 text-sm font-semibold text-cream">Tipo</legend>
        {(["revendedor", "patrocinador"] as const).map((k) => (
          <label
            key={k}
            className={cn(
              "flex h-12 cursor-pointer items-center justify-center rounded-2xl text-sm font-bold ring-1 transition-colors",
              kind === k ? "bg-pink text-night ring-pink" : "text-lilac ring-white/15 hover:bg-white/10",
            )}
          >
            <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />
            {k === "revendedor" ? "Revendedor" : "Patrocinador"}
          </label>
        ))}
      </fieldset>
      <Field id="p-name" label="Nome" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} maxLength={120} />
      <Field
        id="p-phone"
        label="WhatsApp (opcional)"
        inputMode="tel"
        value={maskPhone(phone)}
        onChange={(e) => setPhone(onlyDigits(e.target.value).slice(0, 11))}
        error={errors.phone}
      />
      <Field
        id="p-quota"
        label="Quantidade de ingressos"
        inputMode="numeric"
        placeholder={kind === "revendedor" ? "100" : "4"}
        hint={kind === "revendedor" ? "Padrão: 100" : "Padrão: 4 cortesias"}
        value={quota}
        onChange={(e) => setQuota(onlyDigits(e.target.value).slice(0, 4))}
        error={errors.quota}
      />
      {errors.form && <p role="alert" className="text-sm font-semibold text-danger">{errors.form}</p>}
      <Button type="submit" size="lg" disabled={busy} className="w-full">
        {busy ? "Cadastrando…" : "Cadastrar e gerar link"}
      </Button>
    </form>
  );
}

/** Botão que chama uma ação do parceiro e atualiza a tela. */
export function PartnerActionButton({
  partnerId,
  body,
  confirmText,
  children,
  variant = "ghost",
  className,
}: {
  partnerId: string;
  body: Record<string, unknown>;
  confirmText?: string;
  children: ReactNode;
  variant?: "ghost" | "primary" | "violet";
  className?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run() {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    setError("");
    const { ok, data } = await post(`/api/admin/parceiros/${partnerId}`, body);
    setBusy(false);
    if (!ok) setError(String(data.message ?? "Não foi possível concluir."));
    router.refresh();
  }
  return (
    <span className="inline-grid gap-1">
      <button type="button" onClick={run} disabled={busy} className={buttonClass(variant, "sm", className)}>
        {busy ? "Aguarde…" : children}
      </button>
      {error && <span role="alert" className="text-xs font-semibold text-danger">{error}</span>}
    </span>
  );
}

/** Copia um texto (link do parceiro) para a área de transferência. */
export function CopyButton({ text, label = "Copiar link" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={buttonClass("ghost", "sm")}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          window.prompt("Copie o link:", text);
        }
      }}
    >
      {copied ? "Copiado!" : label}
    </button>
  );
}

/** Registrar repasse (dinheiro entregue pelo revendedor). */
export function PaymentForm({ partnerId }: { partnerId: string }) {
  const router = useRouter();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { ok, data } = await post(`/api/admin/parceiros/${partnerId}`, { action: "payment", amount, note });
    setBusy(false);
    if (!ok) {
      setError(String(data.message ?? "Não foi possível registrar."));
      return;
    }
    setAmount("");
    setNote("");
    router.refresh();
  }
  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end" noValidate>
      <Field id="pay-amount" label="Valor recebido (R$)" inputMode="decimal" placeholder="350,00" value={amount} onChange={(e) => setAmount(e.target.value)} />
      <Field id="pay-note" label="Observação (opcional)" placeholder="Ex.: PIX, dinheiro" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
      <Button type="submit" disabled={busy || !amount} className="h-13">
        {busy ? "Salvando…" : "Registrar repasse"}
      </Button>
      {error && <p role="alert" className="text-sm font-semibold text-danger sm:col-span-3">{error}</p>}
    </form>
  );
}

/** Alterar a cota do parceiro. */
export function QuotaForm({ partnerId, quota }: { partnerId: string; quota: number }) {
  const router = useRouter();
  const [value, setValue] = useState(String(quota));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { ok, data } = await post(`/api/admin/parceiros/${partnerId}`, { action: "quota", quota: Number(value) });
    setBusy(false);
    if (!ok) setError(String(data.message ?? "Valor inválido."));
    router.refresh();
  }
  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2" noValidate>
      <Field
        id="quota"
        label="Cota de ingressos"
        inputMode="numeric"
        className="w-40"
        value={value}
        onChange={(e) => setValue(onlyDigits(e.target.value).slice(0, 4))}
      />
      <Button type="submit" variant="ghost" disabled={busy || value === String(quota) || value === ""} className="h-13">
        Salvar
      </Button>
      {error && <p role="alert" className="w-full text-sm font-semibold text-danger">{error}</p>}
    </form>
  );
}
