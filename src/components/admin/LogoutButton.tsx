"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { cn } from "@/components/ui/primitives";

/** Encerra a sessão do painel e volta para o login. */
export function LogoutButton({ className }: { className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    try {
      await fetch("/api/admin/logout", { method: "POST" });
    } finally {
      router.replace("/admin/login");
      router.refresh();
    }
  }

  return (
    <button
      type="button"
      onClick={logout}
      disabled={busy}
      className={cn(
        "inline-flex h-11 items-center justify-center rounded-full px-4 text-xs font-bold uppercase tracking-wider text-lilac ring-1 ring-white/15 transition-colors hover:bg-white/10 disabled:opacity-50",
        className,
      )}
    >
      {busy ? "Saindo…" : "Sair"}
    </button>
  );
}
