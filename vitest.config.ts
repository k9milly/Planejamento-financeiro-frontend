import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Configuração própria dos testes (ADR-20). Fica separada do `vite.config.ts`
// de propósito: aquele arquivo é gerenciado pelo pacote da Lovable e não deve
// ser editado à mão (ADR-04). Aqui só se ensina ao Vitest o que o app já sabe:
// que `@/…` significa `src/…`.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    // Simula o navegador (localStorage, DOM) — os testes de tela precisam.
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    // Limpa o que um teste deixou no DOM antes do próximo começar.
    setupFiles: ["./src/test/setup.ts"],
  },
});
