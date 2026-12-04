import "server-only";

/**
 * Rate limit simples em memória (janela deslizante por chave).
 * Em serverless cada instância tem sua própria memória — é uma proteção
 * "best effort" contra abuso, não uma garantia global.
 */

type Bucket = number[]; // timestamps (ms) das tentativas dentro da janela
const buckets = new Map<string, Bucket>();
let lastSweep = Date.now();

export type RateLimitResult = { ok: true; remaining: number } | { ok: false; retryAfterSeconds: number };

export function rateLimit(key: string, opts: { limit: number; windowMs: number }): RateLimitResult {
  const now = Date.now();
  sweep(now, opts.windowMs);
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < opts.windowMs);
  if (hits.length >= opts.limit) {
    buckets.set(key, hits);
    const retryAfterMs = opts.windowMs - (now - hits[0]);
    return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)) };
  }
  hits.push(now);
  buckets.set(key, hits);
  return { ok: true, remaining: opts.limit - hits.length };
}

/** Remove chaves velhas de vez em quando para não vazar memória. */
function sweep(now: number, windowMs: number) {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [key, hits] of buckets) {
    if (hits.length === 0 || now - hits[hits.length - 1] > Math.max(windowMs, 60 * 60_000)) buckets.delete(key);
  }
}

/**
 * IP do cliente para rate limit. Só confia em headers que o cliente NÃO controla:
 *  1. x-vercel-forwarded-for — escrito pela Vercel (sobrescreve o que vier do cliente);
 *  2. o ÚLTIMO item de x-forwarded-for — acrescentado pelo proxy mais próximo
 *     (o primeiro item pode ser forjado pelo cliente, pois proxies só acrescentam);
 *  3. x-real-ip — quando um proxy próprio (Nginx) o define a partir do socket.
 * Com TRUSTED_PROXY_HOPS=n (proxies confiáveis em cadeia, ex: Cloudflare + Nginx = 2)
 * usa o n-ésimo item a partir do fim.
 */
export function clientIp(request: Request): string {
  const vercel = request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  if (vercel) return vercel;
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) {
    const hops = fwd
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const trusted = Math.max(1, Number.parseInt(process.env.TRUSTED_PROXY_HOPS ?? "1", 10) || 1);
    const ip = hops[Math.max(0, hops.length - trusted)];
    if (ip) return ip;
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}
