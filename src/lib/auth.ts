import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { env, isProduction } from "@/lib/env";

/**
 * Autenticação do painel/portaria.
 *
 * Modelo simples e suficiente para um evento único: UMA senha compartilhada
 * (ADMIN_PASSWORD) + nome do operador ("Portão 1", "Maria") que fica gravado
 * em cada check-in. A sessão é um cookie httpOnly assinado:
 *
 *   mt_admin = base64url(JSON{ op, exp }) + "." + base64url(HMAC-SHA256(SESSION_SECRET + "\0" + ADMIN_PASSWORD, parte1))
 *
 * A senha entra na chave do HMAC: trocar ADMIN_PASSWORD invalida TODAS as
 * sessões emitidas (logout de emergência se um aparelho da portaria sumir).
 * Trocar SESSION_SECRET tem o mesmo efeito.
 *
 * O mesmo formato é verificado em src/proxy.ts (com Web Crypto, sem importar
 * este módulo) — se mudar aqui, mude lá também.
 */

export const ADMIN_COOKIE = "mt_admin";
export const SESSION_TTL_SECONDS = 12 * 60 * 60; // 12h — um turno de evento

export type AdminSession = { operator: string; expiresAt: number };

type TokenBody = { op: string; exp: number };

/** Chave do HMAC. Lança se o segredo/senha não estiverem configurados (produção). */
function sessionKey(): string {
  const password = env.adminPassword();
  if (!password) throw new Error("ADMIN_PASSWORD não configurado");
  return `${env.sessionSecret()}\u0000${password}`;
}

function hmac(data: string): string {
  return createHmac("sha256", sessionKey()).update(data).digest("base64url");
}

/** Normaliza o nome do operador: sem caracteres de controle, 1..40 chars. */
export function normalizeOperator(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
  return v.length > 0 ? v : null;
}

/** Cria o token de sessão (valor do cookie). */
export function createSession(operator: string, now = Date.now()): { token: string; expiresAt: number } {
  const exp = Math.floor(now / 1000) + SESSION_TTL_SECONDS;
  const body = Buffer.from(JSON.stringify({ op: operator, exp } satisfies TokenBody)).toString("base64url");
  return { token: `${body}.${hmac(body)}`, expiresAt: exp * 1000 };
}

/** Valida assinatura e expiração. Retorna null para qualquer token inválido. */
export function verifySession(token: string | undefined | null, now = Date.now()): AdminSession | null {
  if (!token || token.length > 1024) return null;
  const dot = token.indexOf(".");
  if (dot <= 0 || dot !== token.lastIndexOf(".")) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);

  let expected: Buffer;
  try {
    expected = Buffer.from(hmac(body));
  } catch {
    // SESSION_SECRET ausente em produção → ninguém autentica.
    return null;
  }
  const got = Buffer.from(sig);
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Partial<TokenBody>;
    if (typeof parsed.op !== "string" || typeof parsed.exp !== "number") return null;
    if (parsed.exp * 1000 <= now) return null;
    const operator = normalizeOperator(parsed.op);
    if (!operator) return null;
    return { operator, expiresAt: parsed.exp * 1000 };
  } catch {
    return null;
  }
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

/** Lê a sessão do cookie da requisição atual (Server Components / Route Handlers). */
export async function getAdminSession(): Promise<AdminSession | null> {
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

/**
 * Exige sessão de admin em páginas. Sem sessão → redireciona para o login.
 * `next` (opcional) é para onde voltar após o login.
 */
export async function requireAdmin(next = "/admin"): Promise<{ operator: string }> {
  const session = await getAdminSession();
  if (!session) {
    redirect(`/admin/login?next=${encodeURIComponent(safeAdminNext(next))}`);
  }
  return { operator: session.operator };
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

/** Sessão a partir de um Request (Route Handlers). */
export function getAdminSessionFromRequest(req: Request): AdminSession | null {
  return verifySession(readCookieFromHeader(req.headers.get("cookie"), ADMIN_COOKIE));
}

/** true se a requisição tem sessão de admin válida. */
export function isAdminRequest(req: Request): boolean {
  return getAdminSessionFromRequest(req) !== null;
}

/** Comparação de senha em tempo constante (hash antes para igualar tamanhos). */
export function checkAdminPassword(input: string): boolean {
  const expected = env.adminPassword();
  if (!expected) return false;
  const a = createHash("sha256").update(input, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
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
