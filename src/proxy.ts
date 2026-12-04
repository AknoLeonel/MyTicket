import { NextResponse, type NextRequest } from "next/server";

/**
 * Proxy (antigo "middleware") — primeira barreira do painel admin.
 *
 * Protege /admin/** (exceto /admin/login) e /api/admin/** (exceto login/logout).
 * Sessão da PORTARIA só abre o leitor de QR (/admin/scanner) e o check-in;
 * qualquer outra página do painel volta para o leitor, e as APIs dão 403.
 *
 * Verifica a assinatura do cookie "mt_admin" com Web Crypto, sem importar
 * src/lib/auth.ts (a doc do Next recomenda não depender de módulos
 * compartilhados no proxy, e lib/auth usa "server-only").
 *
 * IMPORTANTE: isto é só a primeira camada. Toda página/rota do admin
 * também chama requireAdmin()/requireStaff()/getAdminSessionFromRequest()
 * (defesa em profundidade). O formato do token deve ser idêntico ao de src/lib/auth.ts.
 */

const COOKIE = "mt_admin";
const DEV_SECRET = "dev-only-insecure-secret-change-me";

type Role = "admin" | "portaria";

/**
 * Chave do HMAC da sessão por papel — espelha sessionKey() de src/lib/auth.ts:
 *  admin    = SESSION_SECRET + "\0" + ADMIN_PASSWORD
 *  portaria = SESSION_SECRET + "\0portaria\0" + PORTARIA_PASSWORD
 * Em produção sem SESSION_SECRET ou sem senha forte (>= 12) → null: ninguém
 * entra com esse papel. Senha da portaria igual à do painel também é recusada.
 * Nunca usa os valores de dev em produção.
 */
function sessionKey(role: Role): string | null {
  const prod = process.env.NODE_ENV === "production";
  const secret = process.env.SESSION_SECRET?.trim() || (prod ? "" : DEV_SECRET);
  const admin = process.env.ADMIN_PASSWORD?.trim() || (prod ? "" : "admin123");
  if (!secret) return null;
  if (role === "admin") {
    if (!admin || (prod && admin.length < 12)) return null;
    return `${secret}\u0000${admin}`;
  }
  const door = process.env.PORTARIA_PASSWORD?.trim() || (prod ? "" : "portaria123");
  if (!door || (prod && (door.length < 12 || door === admin))) return null;
  return `${secret}\u0000portaria\u0000${door}`;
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

/** Papel da sessão válida, ou null. */
async function sessionRole(token: string | undefined): Promise<Role | null> {
  if (!token || token.length > 1024) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;

  const bodyBytes = base64urlToBytes(body);
  if (!bodyBytes) return null;
  let parsed: { op?: unknown; exp?: unknown; r?: unknown };
  try {
    parsed = JSON.parse(new TextDecoder().decode(bodyBytes)) as { op?: unknown; exp?: unknown; r?: unknown };
  } catch {
    return null;
  }
  // O papel vem do corpo, mas só vale se a assinatura com a chave DESSE papel bater.
  const role: Role = parsed.r === "p" ? "portaria" : "admin";
  const secret = sessionKey(role);
  if (!secret) return null;

  const sigBytes = base64urlToBytes(sig);
  if (!sigBytes) return null;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "verify",
  ]);
  // subtle.verify compara em tempo constante.
  const ok = await crypto.subtle.verify("HMAC", key, sigBytes, enc.encode(body));
  if (!ok) return null;
  const valid = typeof parsed.op === "string" && typeof parsed.exp === "number" && parsed.exp * 1000 > Date.now();
  return valid ? role : null;
}

/** O que a sessão da portaria pode abrir: só o leitor de QR e o check-in. */
function portariaAllowed(pathname: string): boolean {
  return pathname === "/admin/scanner" || pathname.startsWith("/admin/scanner/") || pathname === "/api/admin/checkin";
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const isLoginPage = pathname === "/admin/login" || pathname.startsWith("/admin/login/");
  // logout é liberado: limpar um cookie expirado não deve dar 401.
  const isLoginApi = pathname === "/api/admin/login" || pathname === "/api/admin/logout";
  if (isLoginPage || isLoginApi) return NextResponse.next();

  const role = await sessionRole(request.cookies.get(COOKIE)?.value);
  if (role === "admin") return NextResponse.next();
  if (role === "portaria") {
    if (portariaAllowed(pathname)) return NextResponse.next();
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    const url = request.nextUrl.clone();
    url.pathname = "/admin/scanner";
    url.search = "";
    return NextResponse.redirect(url);
  }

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
