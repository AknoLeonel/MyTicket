import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      // "server-only" lança erro fora de Server Components; nos testes vira módulo vazio.
      { find: /^server-only$/, replacement: r("./node_modules/server-only/empty.js") },
      { find: /^@\//, replacement: `${r("./src")}/` },
    ],
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // Garante que o MemoryStore nunca grave .data/ durante os testes.
    env: { NODE_ENV: "test" },
  },
});
