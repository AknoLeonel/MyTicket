import { NextResponse, type NextRequest } from "next/server";

/**
 * Proxy (antigo "middleware") — primeira barreira do painel admin.
 *
 * Protege /admin/** (exceto /admin/login) e /api/admin/** (exceto login/logout).
 * Verifica a assinatura do cookie "mt_admin" com Web Crypto, sem importar
 * src/lib/auth.ts (a doc do Next recomenda não depender de módulos
 * compartilhados no proxy, e lib/auth usa "server-only").
 *
 * IMPORTANTE: isto é só a primeira camada. Toda página/rota do admin
 * também chama requireAdmin()/isAdminRequest() (defesa em profundidade).
 * O formato do token deve ser idêntico ao de src/lib/auth.ts.
 */

const COOKIE = "mt_admin";
const DEV_SECRET = "dev-only-insecure-secret-change-me";

/**
 * Chave do HMAC da sessão — espelha sessionKey() de src/lib/auth.ts:
 * SESSION_SECRET + senha do painel, então trocar ADMIN_PASSWORD derruba todas
 * as sessões. Em produção (inclusive modo demo) sem SESSION_SECRET ou sem
 * ADMIN_PASSWORD forte (>= 12) → null: ninguém entra. Nunca usa o segredo de dev em produção.
 */
function sessionKey(): string | null {
  const prod = process.env.NODE_ENV === "production";
  const secret = process.env.SESSION_SECRET?.trim() || (prod ? "" : DEV_SECRET);
  const password = process.env.ADMIN_PASSWORD?.trim() || (prod ? "" : "admin123");
  if (!secret || !password || (prod && password.length < 12)) return null;
  return `${secret}\u0000${password}`;
}

function base64urlToBytes(s: string): Uint8Array<ArrayBuffer> | null {
  try {
    const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

async function isValidToken(token: string | undefined): Promise<boolean> {
  if (!token || token.length > 1024) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [body, sig] = parts;
  const secret = sessionKey();
  if (!secret) return false;

  const sigBytes = base64urlToBytes(sig);
  if (!sigBytes) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "verify",
  ]);
  // subtle.verify compara em tempo constante.
  const ok = await crypto.subtle.verify("HMAC", key, sigBytes, enc.encode(body));
  if (!ok) return false;

  const bodyBytes = base64urlToBytes(body);
  if (!bodyBytes) return false;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(bodyBytes)) as { op?: unknown; exp?: unknown };
    return typeof parsed.op === "string" && typeof parsed.exp === "number" && parsed.exp * 1000 > Date.now();
  } catch {
    return false;
  }
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const isLoginPage = pathname === "/admin/login" || pathname.startsWith("/admin/login/");
  // logout é liberado: limpar um cookie expirado não deve dar 401.
  const isLoginApi = pathname === "/api/admin/login" || pathname === "/api/admin/logout";
  if (isLoginPage || isLoginApi) return NextResponse.next();

  if (await isValidToken(request.cookies.get(COOKIE)?.value)) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const url = request.nextUrl.clone();
  url.pathname = "/admin/login";
  url.search = `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/admin", "/admin/:path*", "/api/admin/:path*"],
};
