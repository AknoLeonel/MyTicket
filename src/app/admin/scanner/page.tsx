import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Scanner } from "@/components/admin/Scanner";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Leitor de QR",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  // Evita zoom acidental com toques rápidos na portaria.
  maximumScale: 1,
  userScalable: false,
};

export default function ScannerPage() {
  return (
    <Suspense fallback={<div className="fixed inset-0 bg-black" aria-busy="true" />}>
      <ScannerGate />
    </Suspense>
  );
}

async function ScannerGate() {
  const { operator } = await requireAdmin("/admin/scanner");
  return <Scanner operator={operator} />;
}
