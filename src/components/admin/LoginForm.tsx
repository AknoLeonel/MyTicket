"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/primitives";

const OPERATOR_KEY = "mt_admin_operator";

const ERRORS: Record<string, string> = {
  invalid_password: "Senha incorreta.",
  operator_required: "Informe seu nome ou o portão.",
  rate_limited: "Muitas tentativas. Aguarde alguns minutos e tente de novo.",
  not_configured: "O acesso ao painel ainda não foi configurado no servidor.",
  validation: "Preencha a senha e o nome do operador.",
};

export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const ids = { op: useId(), pw: useId(), err: useId() };
  const operatorRef = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Lembra o nome do operador neste aparelho (campo não controlado: preenche o DOM direto).
  useEffect(() => {
    try {
      const saved = localStorage.getItem(OPERATOR_KEY);
      if (saved && operatorRef.current && !operatorRef.current.value) operatorRef.current.value = saved;
    } catch {
      /* modo privado */
    }
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    const operator = operatorRef.current?.value.trim() ?? "";
    if (!operator) return setError(ERRORS.operator_required);
    if (!password) return setError(ERRORS.validation);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, operator }),
      });
      if (res.ok) {
        try {
          localStorage.setItem(OPERATOR_KEY, operator);
        } catch {
          /* ignore */
        }
        const data = (await res.json().catch(() => ({}))) as { role?: string };
        // Senha da portaria abre só o leitor de QR.
        router.replace(data.role === "portaria" ? "/admin/scanner" : next);
        router.refresh();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setError(ERRORS[data.error ?? ""] ?? "Não foi possível entrar. Tente novamente.");
      setPassword("");
    } catch {
      setError("Sem conexão com o servidor. Verifique a internet.");
    } finally {
      setBusy(false);
    }
  }

  const input =
    "h-14 w-full rounded-2xl bg-night/70 px-4 text-base text-cream ring-1 ring-white/15 placeholder:text-lilac/50 focus:outline-none focus:ring-2 focus:ring-pink";

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5" aria-describedby={error ? ids.err : undefined}>
      <div className="space-y-2">
        <label htmlFor={ids.op} className="block text-sm font-bold text-lilac">
          Operador / portão
        </label>
        <input
          id={ids.op}
          name="operator"
          ref={operatorRef}
          defaultValue=""
          placeholder="Ex: Portão 1 ou Maria"
          autoComplete="nickname"
          maxLength={40}
          required
          className={input}
        />
        <p className="text-xs text-lilac/70">Fica registrado em cada entrada validada.</p>
      </div>

      <div className="space-y-2">
        <label htmlFor={ids.pw} className="block text-sm font-bold text-lilac">
          Senha
        </label>
        <div className="relative">
          <input
            id={ids.pw}
            name="password"
            type={show ? "text" : "password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
            className={`${input} pr-24`}
          />
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            className="absolute inset-y-1.5 right-1.5 rounded-xl px-3 text-xs font-bold uppercase tracking-wider text-lilac hover:bg-white/10"
            aria-pressed={show}
          >
            {show ? "Ocultar" : "Mostrar"}
          </button>
        </div>
      </div>

      {error && (
        <p id={ids.err} role="alert" className="rounded-2xl bg-danger/15 px-4 py-3 text-sm font-semibold text-danger">
          {error}
        </p>
      )}

      <Button type="submit" size="lg" className="w-full" disabled={busy}>
        {busy ? "Entrando…" : "Entrar"}
      </Button>
    </form>
  );
}
