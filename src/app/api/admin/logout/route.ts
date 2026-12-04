import { NextResponse } from "next/server";
import { ADMIN_COOKIE } from "@/lib/auth";
import { isProduction } from "@/lib/env";

/** POST /api/admin/logout → limpa o cookie de sessão. */
export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, "", {
    httpOnly: true,
    secure: isProduction(),
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
