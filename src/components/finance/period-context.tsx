import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { ANO_ATUAL } from "@/lib/finance-data";

interface PeriodValue {
  month: number; // 0 = ano inteiro
  year: number;
  setMonth: (m: number) => void;
  setYear: (y: number) => void;
}

const PeriodContext = createContext<PeriodValue | null>(null);

const CHAVE_MES = "planejamento:periodo:mes";
const CHAVE_ANO = "planejamento:periodo:ano";

// Mês atual (1-12), com 0 reservado para "Ano inteiro" — mesma convenção do
// <select> no AppShell. `getMonth()` é 0-indexado (setembro = 8), por isso o
// +1.
function mesAtual(): number {
  return new Date().getMonth() + 1;
}

// Lê uma preferência de período do localStorage, validando o valor antes de
// confiar nele — um dado corrompido ou de uma versão antiga não pode deixar a
// tela num estado inválido, só cair no padrão. Também cobre SSR (TanStack
// Start renderiza a primeira vez no servidor, onde `localStorage` não
// existe) do mesmo jeito que o __root.tsx já faz para a sessão.
function lerPreferencia(chave: string, ehValido: (n: number) => boolean, padrao: number): number {
  try {
    const bruto = localStorage.getItem(chave);
    if (bruto === null) return padrao;
    const n = Number(bruto);
    return Number.isInteger(n) && ehValido(n) ? n : padrao;
  } catch {
    return padrao;
  }
}

function salvarPreferencia(chave: string, valor: number) {
  try {
    localStorage.setItem(chave, String(valor));
  } catch {
    // Storage indisponível (modo privado, quota etc.) — a preferência só não
    // sobrevive a um reload, sem quebrar a troca de período nesta sessão.
  }
}

export function PeriodProvider({ children }: { children: ReactNode }) {
  // Nota: `0` ("Ano inteiro") é um valor válido e precisa ser tratado como tal
  // — por isso a leitura acima compara com `=== null`, nunca com `!valor`.
  const [month, setMonthState] = useState(() =>
    lerPreferencia(CHAVE_MES, (n) => n >= 0 && n <= 12, mesAtual()),
  );
  const [year, setYearState] = useState(() =>
    lerPreferencia(CHAVE_ANO, (n) => n === ANO_ATUAL - 1 || n === ANO_ATUAL, ANO_ATUAL),
  );

  function setMonth(m: number) {
    setMonthState(m);
    salvarPreferencia(CHAVE_MES, m);
  }
  function setYear(y: number) {
    setYearState(y);
    salvarPreferencia(CHAVE_ANO, y);
  }

  const value = useMemo(() => ({ month, year, setMonth, setYear }), [month, year]);
  return <PeriodContext.Provider value={value}>{children}</PeriodContext.Provider>;
}

export function usePeriod() {
  const ctx = useContext(PeriodContext);
  if (!ctx) throw new Error("usePeriod deve ser usado dentro de PeriodProvider");
  return ctx;
}
