import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { LoginForm } from "@/components/admin/LoginForm";
import { Blob, Card, Logo, Pill, Sparkle, Squiggle } from "@/components/ui/primitives";
import { getStaffSession, ROLE_HOME, safeAdminNext } from "@/lib/auth";
import { env } from "@/lib/env";

export const metadata: Metadata = {
  title: "Entrar",
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function AdminLoginPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="bg-brand relative isolate flex min-h-dvh flex-1 items-center justify-center overflow-hidden px-5 py-10">
      {/* Decoração da identidade visual */}
      <Blob className="pointer-events-none absolute -top-24 -right-24 -z-10 size-72 text-pink/40" />
      <Blob className="pointer-events-none absolute -bottom-32 -left-28 -z-10 size-80 text-violet/40" />
      <Squiggle className="pointer-events-none absolute top-10 left-6 -z-10 h-6 w-32 text-white/70" />
      <Sparkle className="pointer-events-none absolute right-10 bottom-16 -z-10 size-8 text-cream motion-safe:animate-float" />

      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <Logo />
          <Pill>Área da equipe</Pill>
          <h1 className="font-display text-2xl font-black uppercase leading-tight tracking-tight">
            Painel &amp; <span className="font-script text-4xl normal-case text-pink">portaria</span>
          </h1>
        </div>
        <Card className="bg-grape/80">
          <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-white/5" aria-busy="true" />}>
            <LoginGate searchParams={searchParams} />
          </Suspense>
        </Card>
        <p className="mt-6 text-center text-xs text-lilac/70">Acesso restrito à organização do evento.</p>
      </div>
    </main>
  );
}

/** Parte dinâmica: lê searchParams, cookie e configuração em tempo de requisição. */
async function LoginGate({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const sp = await searchParams;
  const next = safeAdminNext(Array.isArray(sp.next) ? sp.next[0] : sp.next);

  if (!env.adminPassword()) {
    return (
      <div role="alert" className="space-y-3 text-sm">
        <p className="font-display text-base font-bold text-warning">Painel não configurado</p>
        <p className="text-lilac">
          Defina a variável de ambiente <code className="rounded bg-night px-1.5 py-0.5 text-cream">ADMIN_PASSWORD</code>{" "}
          (e <code className="rounded bg-night px-1.5 py-0.5 text-cream">SESSION_SECRET</code>) no servidor e faça um novo
          deploy para liberar o acesso.
        </p>
      </div>
    );
  }

  const session = await getStaffSession();
  if (session) redirect(session.role === "admin" ? next : ROLE_HOME[session.role]);

  return <LoginForm next={next} />;
}
