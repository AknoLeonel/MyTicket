import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ADMIN_COOKIE,
  checkStaffPassword,
  clientIp,
  consumeLoginAttempt,
  createSession,
  normalizeOperator,
  resetLoginAttempts,
  sessionCookieOptions,
} from "@/lib/auth";
import { env } from "@/lib/env";

const Body = z.object({
  password: z.string().min(1).max(200),
  operator: z.string().max(80),
});

/** POST /api/admin/login {password, operator} → {ok:true, role} + cookie mt_admin (papel pela senha). */
export async function POST(req: Request) {
  if (!env.adminPassword()) {
    return NextResponse.json({ error: "not_configured" }, { status: 503 });
  }

  const ip = clientIp(req);
  const limit = consumeLoginAttempt(ip);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "rate_limited" },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "validation" }, { status: 400 });
  }
  const operator = normalizeOperator(parsed.data.operator);
  if (!operator) {
    return NextResponse.json({ error: "operator_required" }, { status: 400 });
  }
  const role = checkStaffPassword(parsed.data.password);
  if (!role) {
    return NextResponse.json({ error: "invalid_password" }, { status: 401 });
  }

  let session: ReturnType<typeof createSession>;
  try {
    session = createSession(operator, role);
  } catch {
    // SESSION_SECRET ausente em produção.
    return NextResponse.json({ error: "not_configured" }, { status: 503 });
  }
  resetLoginAttempts(ip);

  const res = NextResponse.json({ ok: true, operator, role });
  res.cookies.set(ADMIN_COOKIE, session.token, sessionCookieOptions(session.expiresAt));
  res.headers.set("Cache-Control", "no-store");
  return res;
}
