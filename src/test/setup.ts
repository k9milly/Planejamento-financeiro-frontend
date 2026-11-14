import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// O Testing Library só desmonta sozinho as telas dos testes quando o Vitest
// roda com `globals: true`. Aqui os globais ficam desligados (cada teste
// importa o que usa), então a limpeza é registrada na mão.
afterEach(() => {
  cleanup();
});
