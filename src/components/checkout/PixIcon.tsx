import { cn } from "@/components/ui/primitives";

/** Logotipo PIX simplificado. */
export function PixIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("size-5", className)} aria-hidden fill="currentColor">
      <path d="M17.6 17.3a3 3 0 0 1-2.1-.9l-3-3a.6.6 0 0 0-.8 0l-3 3a3 3 0 0 1-2.2.9h-.6l3.8 3.8a3 3 0 0 0 4.3 0l3.8-3.8h-.2ZM6.5 6.7c.8 0 1.6.3 2.2.9l3 3c.2.2.6.2.8 0l3-3c.6-.6 1.3-.9 2.1-.9h.2L14 2.9a3 3 0 0 0-4.3 0L5.9 6.7h.6Zm14.6 3.2-2.3-2.3h-1.2c-.5 0-1 .2-1.4.6l-3 3a1.6 1.6 0 0 1-2.3 0l-3-3c-.4-.4-.9-.6-1.4-.6H5.1L2.9 9.9a3 3 0 0 0 0 4.3l2.2 2.2h1.4c.5 0 1-.2 1.4-.6l3-3c.6-.6 1.7-.6 2.3 0l3 3c.4.4.9.6 1.4.6h1.2l2.3-2.3a3 3 0 0 0 0-4.2Z" />
    </svg>
  );
}
