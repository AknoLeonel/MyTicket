/** Formatadores pt-BR usados em todo o app (servidor e cliente). */

const TZ = "America/Bahia";

export function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** "R$ 25" (sem centavos quando inteiro) — para chamadas grandes de preço. */
export function formatBRLShort(cents: number): string {
  return cents % 100 === 0 ? `R$ ${cents / 100}` : formatBRL(cents);
}

export function formatDateLong(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: TZ,
  });
}

export function formatDateShort(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", timeZone: TZ });
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
}

export function formatDateTime(iso: string): string {
  return `${new Date(iso).toLocaleDateString("pt-BR", { timeZone: TZ })} ${formatTime(iso)}`;
}

export function onlyDigits(v: string): string {
  return v.replace(/\D/g, "");
}

export function maskCpf(v: string): string {
  const d = onlyDigits(v).slice(0, 11);
  return d
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
}

export function maskPhone(v: string): string {
  const d = onlyDigits(v).slice(0, 11);
  if (d.length <= 10) return d.replace(/(\d{2})(\d)/, "($1) $2").replace(/(\d{4})(\d)/, "$1-$2");
  return d.replace(/(\d{2})(\d)/, "($1) $2").replace(/(\d{5})(\d)/, "$1-$2");
}

/** CPF "***.456.789-**" para exibir sem expor o documento inteiro. */
export function redactCpf(cpf: string): string {
  const d = onlyDigits(cpf);
  if (d.length !== 11) return "***";
  return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
}

export function isValidCpf(v: string): boolean {
  const cpf = onlyDigits(v);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const calc = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(cpf[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return calc(9) === Number(cpf[9]) && calc(10) === Number(cpf[10]);
}

/** Só a primeira letra maiúscula ("sábado, 23 de janeiro" → "Sábado, 23 de janeiro"). */
export function capitalizeFirst(s: string): string {
  return s.charAt(0).toLocaleUpperCase("pt-BR") + s.slice(1);
}

/** "19/12" — dia/mês no fuso da Bahia. */
export function formatDayMonth(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: TZ });
}

/** Último dia em que um lote vende, dado o `endsAt` exclusivo (meia-noite → dia anterior). */
export function formatLastDay(endsAtIso: string): string {
  return formatDayMonth(new Date(Date.parse(endsAtIso) - 1).toISOString());
}

/** Valor em reais digitado ("150", "150,50", "1.250,00") → centavos. */
export function parseReais(v: unknown): number | null {
  let s = String(v ?? "").replace(/\s|R\$/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ""); // "1.250" = mil duzentos e cinquenta
  if (!/^-?\d{1,7}(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}
