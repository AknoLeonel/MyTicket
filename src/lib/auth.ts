import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { env, isProduction } from "@/lib/env";

/**
 * Autenticação do painel/portaria.
 *
 * Duas senhas compartilhadas + nome do operador ("Portão 1", "Maria") que fica
 * gravado em cada check-in:
 *  - ADMIN_PASSWORD    → papel "admin": painel inteiro (pedidos, revenda, leitor).
 *  - PORTARIA_PASSWORD → papel "portaria": SÓ o leitor de QR.
 *
 * A sessão é um cookie httpOnly assinado:
 *
 *   mt_admin = base64url(JSON{ op, exp, r? }) + "." + base64url(HMAC-SHA256(chave(papel), parte1))
 *   chave(admin)    = SESSION_SECRET + "\0" + ADMIN_PASSWORD
 *   chave(portaria) = SESSION_SECRET + "\0portaria\0" + PORTARIA_PASSWORD
 *   r = "p" para portaria; ausente = admin (cookies antigos continuam valendo).
 *
 * A senha entra na chave do HMAC: trocar ADMIN_PASSWORD derruba as sessões do
 * painel; trocar PORTARIA_PASSWORD derruba só os aparelhos da portaria.
 * Trocar SESSION_SECRET derruba todos.
 *
 * O mesmo formato é verificado em src/proxy.ts (com Web Crypto, sem importar
 * este módulo) — se mudar aqui, mude lá também.
 */

export const ADMIN_COOKIE = "mt_admin";
export const SESSION_TTL_SECONDS = 12 * 60 * 60; // 12h — um turno de evento

export type StaffRole = "admin" | "portaria";
export type AdminSession = { operator: string; expiresAt: number; role: StaffRole };

type TokenBody = { op: string; exp: number; r?: "p" };

/** Chave do HMAC por papel. Lança se o segredo/senha não estiverem configurados. */
function sessionKey(role: StaffRole): string {
  if (role === "portaria") {
    const password = env.portariaPassword();
    if (!password) throw new Error("PORTARIA_PASSWORD não configurado");
    return `${env.sessionSecret()}\u0000portaria\u0000${password}`;
  }
  const password = env.adminPassword();
  if (!password) throw new Error("ADMIN_PASSWORD não configurado");
  return `${env.sessionSecret()}\u0000${password}`;
}

function hmac(data: string, role: StaffRole): string {
  return createHmac("sha256", sessionKey(role)).update(data).digest("base64url");
}

/** Normaliza o nome do operador: sem caracteres de controle, 1..40 chars. */
export function normalizeOperator(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
  return v.length > 0 ? v : null;
}

/** Cria o token de sessão (valor do cookie). */
export function createSession(
  operator: string,
  role: StaffRole = "admin",
  now = Date.now(),
): { token: string; expiresAt: number } {
  const exp = Math.floor(now / 1000) + SESSION_TTL_SECONDS;
  const payload: TokenBody = role === "portaria" ? { op: operator, exp, r: "p" } : { op: operator, exp };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return { token: `${body}.${hmac(body, role)}`, expiresAt: exp * 1000 };
}

/** Valida assinatura e expiração. Retorna null para qualquer token inválido. */
export function verifySession(token: string | undefined | null, now = Date.now()): AdminSession | null {
  if (!token || token.length > 1024) return null;
  const dot = token.indexOf(".");
  if (dot <= 0 || dot !== token.lastIndexOf(".")) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);

  // O papel vem do corpo, mas só vale se a assinatura com a chave DESSE papel bater.
  let parsed: Partial<TokenBody>;
  try {
    parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Partial<TokenBody>;
  } catch {
    return null;
  }
  const role: StaffRole = parsed.r === "p" ? "portaria" : "admin";

  let expected: Buffer;
  try {
    expected = Buffer.from(hmac(body, role));
  } catch {
    // Segredo/senha ausente em produção → ninguém autentica com esse papel.
    return null;
  }
  const got = Buffer.from(sig);
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) return null;

  if (typeof parsed.op !== "string" || typeof parsed.exp !== "number") return null;
  if (parsed.exp * 1000 <= now) return null;
  const operator = normalizeOperator(parsed.op);
  if (!operator) return null;
  return { operator, expiresAt: parsed.exp * 1000, role };
}

/** Opções do cookie de sessão (usadas no login). */
export function sessionCookieOptions(expiresAt: number) {
  return {
    httpOnly: true,
    secure: isProduction(),
    sameSite: "lax" as const,
    path: "/",
    expires: new Date(expiresAt),
  };
}

/** Lê a sessão (painel OU portaria) do cookie da requisição atual. */
export async function getStaffSession(): Promise<AdminSession | null> {
  const store = await cookies();
  // Com cacheComponents, cookies() pode resolver num prerender de runtime
  // (prefetch parcial); verifySession lê o relógio (Date.now) para checar a
  // expiração, então garantimos que isso só rode no momento da requisição.
  await connection();
  return verifySession(store.get(ADMIN_COOKIE)?.value);
}

/** Garante que `next` é um caminho interno do painel (evita open redirect). */
export function safeAdminNext(next: unknown, fallback = "/admin"): string {
  if (typeof next !== "string") return fallback;
  if (!next.startsWith("/admin") || next.startsWith("//") || next.includes("\\")) return fallback;
  if (next.startsWith("/admin/login")) return fallback;
  return next;
}

/** Página inicial de cada papel depois do login. */
export const ROLE_HOME: Record<StaffRole, string> = { admin: "/admin", portaria: "/admin/scanner" };

/**
 * Exige sessão do PAINEL (papel admin) em páginas. Sem sessão → login;
 * sessão da portaria → leitor de QR. `next` é para onde voltar após o login.
 */
export async function requireAdmin(next = "/admin"): Promise<{ operator: string }> {
  const session = await getStaffSession();
  if (!session) {
    redirect(`/admin/login?next=${encodeURIComponent(safeAdminNext(next))}`);
  }
  if (session.role !== "admin") redirect(ROLE_HOME[session.role]);
  return { operator: session.operator };
}

/** Exige sessão do painel OU da portaria (leitor de QR). */
export async function requireStaff(next = "/admin/scanner"): Promise<AdminSession> {
  const session = await getStaffSession();
  if (!session) {
    redirect(`/admin/login?next=${encodeURIComponent(safeAdminNext(next))}`);
  }
  return session;
}

function readCookieFromHeader(header: string | null, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) {
      const raw = part.slice(i + 1).trim();
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return undefined;
}

/** Sessão do painel OU da portaria a partir de um Request (só para o check-in). */
export function getStaffSessionFromRequest(req: Request): AdminSession | null {
  return verifySession(readCookieFromHeader(req.headers.get("cookie"), ADMIN_COOKIE));
}

/** Sessão do PAINEL (papel admin) a partir de um Request. Portaria → null. */
export function getAdminSessionFromRequest(req: Request): AdminSession | null {
  const session = getStaffSessionFromRequest(req);
  return session?.role === "admin" ? session : null;
}

/** true se a requisição tem sessão de admin válida. */
export function isAdminRequest(req: Request): boolean {
  return getAdminSessionFromRequest(req) !== null;
}

function samePassword(input: string, expected: string | undefined): boolean {
  if (!expected) return false;
  // Hash antes para igualar tamanhos → comparação em tempo constante.
  const a = createHash("sha256").update(input, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}

/** Qual papel a senha digitada abre (painel tem prioridade), ou null. */
export function checkStaffPassword(input: string): StaffRole | null {
  const admin = samePassword(input, env.adminPassword());
  const portaria = samePassword(input, env.portariaPassword());
  if (admin) return "admin";
  if (portaria) return "portaria";
  return null;
}

// ---------------------------------------------------------------------------
// Rate limit do login (memória do processo). Em serverless cada instância tem
// seu próprio contador — é uma barreira contra força bruta casual, não absoluta.
// ---------------------------------------------------------------------------

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
/** Teto GLOBAL (todos os IPs) de tentativas por janela: barra força bruta com IPs rotativos. */
const LOGIN_GLOBAL_MAX = 60;
const GLOBAL_KEY = "*";

/** Conta uma tentativa. Retorna false se o IP estourou o limite. */
export function consumeLoginAttempt(ip: string, now = Date.now()): { allowed: boolean; retryAfterSec: number } {
  // Limpeza oportunista para o Map não crescer indefinidamente.
  if (loginAttempts.size > 5000) {
    for (const [k, v] of loginAttempts) if (v.resetAt <= now) loginAttempts.delete(k);
  }
  const global = bump(GLOBAL_KEY, now);
  const local = bump(ip, now);
  if (global.count > LOGIN_GLOBAL_MAX) return { allowed: false, retryAfterSec: global.retryAfterSec };
  return { allowed: local.count <= LOGIN_MAX_ATTEMPTS, retryAfterSec: local.retryAfterSec };
}

function bump(key: string, now: number): { count: number; retryAfterSec: number } {
  const entry = loginAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return { count: 1, retryAfterSec: 0 };
  }
  entry.count += 1;
  return { count: entry.count, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
}

/** Login bem-sucedido zera o contador do IP e devolve a tentativa ao contador global. */
export function resetLoginAttempts(ip: string) {
  loginAttempts.delete(ip);
  const g = loginAttempts.get(GLOBAL_KEY);
  if (g && g.count > 0) g.count -= 1;
}

/** IP do cliente — mesma regra (anti-spoofing) do rate limit geral. */
export { clientIp } from "@/lib/rate-limit";
