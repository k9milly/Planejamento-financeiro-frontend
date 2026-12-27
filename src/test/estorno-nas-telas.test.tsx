/**
 * O estorno (ADR-21) nas telas de leitura: Dashboard, Tabela Dinâmica e a lista
 * de Lançamentos. O que cada tela precisa dizer quando o gasto foi abatido por um
 * estorno, inclusive quando a categoria fica negativa.
 *
 * Como funciona, em linguagem simples: cada página é desenhada de verdade num
 * "navegador de mentira" (jsdom), com a `api` trocada por respostas combinadas
 * aqui; o teste confere o texto que apareceu.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PeriodProvider } from "@/components/finance/period-context";
import { api, type ResumoAno, type ResumoMes } from "@/lib/api-client";
import { mesAtual, type Categoria, type Conta, type Lancamento } from "@/lib/finance-data";
import { Route as RotaDoDashboard } from "@/routes/index";
import { Route as RotaDaTabela } from "@/routes/tabela-dinamica";
import { Route as RotaDeLancamentos } from "@/routes/lancamentos";

// Menu, topo e links precisam do roteador completo, que não é o que se testa aqui.
vi.mock("@/components/finance/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));
// O gráfico de pizza mede o tamanho da tela, que o jsdom não tem.
vi.mock("recharts", async (original) => ({
  ...(await original<typeof import("recharts")>()),
  ResponsiveContainer: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

function pagina(rota: { options: { component?: unknown } }) {
  const Componente = rota.options.component as () => ReactNode;
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={cliente}>
      <PeriodProvider>
        <Componente />
      </PeriodProvider>
    </QueryClientProvider>
  );
}

const contas: Conta[] = [
  { id: "3", nome: "Nubank", cor: "#80f", tipo: "corrente", diaFechamentoFatura: null },
];
const categorias: Categoria[] = [
  { id: "7", nome: "Vestuário", cor: "#a0a", ativa: true },
  { id: "8", nome: "Mercado", cor: "#0a0", ativa: true },
];

const mes = (numero: number, extra: Partial<ResumoMes> = {}): ResumoMes => ({
  mes: numero,
  nomeMes: String(numero),
  entradas: 0,
  saidas: 0,
  estornos: 0,
  guardadoNoMes: 0,
  saldo: 0,
  saldoInicial: 0,
  guardadoAcumulado: 0,
  rendimentos: 0,
  perdas: 0,
  transferido: 0,
  porConta: [],
  porCartao: [],
  gastosPorCategoria: [],
  ...extra,
});

function resumoDoAno(
  meses: Record<number, Partial<ResumoMes>>,
  extra: Partial<ResumoAno> = {},
): ResumoAno {
  return {
    ano: new Date().getFullYear(),
    arquivado: false,
    totalGuardado: 0,
    saldoFinal: 0,
    totalEntradas: 0,
    totalSaidas: 0,
    totalEstornos: 0,
    porConta: [],
    porCartao: [],
    meses: Array.from({ length: 12 }, (_, i) => mes(i + 1, meses[i + 1])),
    ...extra,
  };
}

beforeEach(() => {
  vi.spyOn(api, "listarContas").mockResolvedValue(contas);
  vi.spyOn(api, "listarCategorias").mockResolvedValue(categorias);
  vi.spyOn(api, "listarLancamentos").mockResolvedValue([]);
  vi.spyOn(api, "listarCaixinhas").mockResolvedValue([]);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Dashboard", () => {
  it("com estornos no período, diz quanto já foi descontado das saídas", async () => {
    vi.spyOn(api, "resumo").mockResolvedValue(
      resumoDoAno(
        { [mesAtual()]: { saidas: 70, estornos: 30 } },
        { totalSaidas: 70, totalEstornos: 30 },
      ),
    );
    render(pagina(RotaDoDashboard));

    expect(await screen.findByText(/já descontados R\$\s30,00 de estornos/)).toBeTruthy();
  });

  it("sem estorno, não fala em estorno", async () => {
    vi.spyOn(api, "resumo").mockResolvedValue(
      resumoDoAno({ [mesAtual()]: { saidas: 70 } }, { totalSaidas: 70 }),
    );
    render(pagina(RotaDoDashboard));

    await screen.findByText(/Saídas do Período/);
    await waitFor(() => expect(screen.getByText(/R\$\s70,00/)).toBeTruthy());
    expect(screen.queryByText(/estornos/)).toBeNull();
  });
});

describe("Tabela Dinâmica", () => {
  it("categoria negativa aparece negativa, e não some da tabela", async () => {
    vi.spyOn(api, "resumo").mockResolvedValue(
      resumoDoAno({
        1: { gastosPorCategoria: [{ categoria: "Vestuário", total: -20, percentual: 0 }] },
        2: { gastosPorCategoria: [{ categoria: "Mercado", total: 50, percentual: 100 }] },
      }),
    );
    render(pagina(RotaDaTabela));

    const linha = (await screen.findByText("Vestuário")).closest("tr") as HTMLElement;
    // O gasto do mês (e o total da linha) sai negativo, sem arredondar para zero.
    expect(within(linha).getAllByText(/-\s?R\$\s20,00/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Mercado")).toBeTruthy();
  });
});

describe("lista de Lançamentos", () => {
  const estorno: Lancamento = {
    id: "9",
    data: "2026-11-10",
    descricao: "Devolução da blusa",
    valor: 30,
    tipo: "estorno",
    contaId: "3",
    categoriaId: "7",
  };
  const saida: Lancamento = {
    id: "8",
    data: "2026-11-09",
    descricao: "Blusa",
    valor: 100,
    tipo: "saida",
    contaId: "3",
    categoriaId: "7",
    formaPagamento: "pix",
  };

  beforeEach(() => {
    vi.spyOn(RotaDeLancamentos, "useSearch").mockReturnValue({});
  });

  it("estorno aparece com rótulo e cor próprios, que não são os de entrada nem de saída", async () => {
    vi.spyOn(api, "listarLancamentos").mockResolvedValue([saida, estorno]);
    render(pagina(RotaDeLancamentos));

    const linhaDoEstorno = (await screen.findByText("Devolução da blusa")).closest(
      "tr",
    ) as HTMLElement;
    const selo = within(linhaDoEstorno).getByText("Estorno");
    expect(selo.className).toContain("text-refund");
    expect(selo.className).not.toMatch(/income|expense/);
    expect(within(linhaDoEstorno).getByText(/R\$\s30,00/).className).toContain("text-refund");

    // A saída ao lado continua com a cor de saída.
    const linhaDaSaida = screen.getByText("Blusa").closest("tr") as HTMLElement;
    expect(within(linhaDaSaida).getByText("Saída").className).toContain("text-expense");
  });

  it("o rodapé mostra os estornos à parte, sem misturar com entradas nem saídas", async () => {
    vi.spyOn(api, "listarLancamentos").mockResolvedValue([saida, estorno]);
    render(pagina(RotaDeLancamentos));

    const rodape = (await screen.findByText(/2 lançamentos/)) as HTMLElement;
    expect(rodape.textContent).toMatch(/R\$\s100,00 em saídas/);
    expect(rodape.textContent).toMatch(/R\$\s30,00 em estornos/);
    expect(rodape.textContent).not.toMatch(/entradas/);
  });

  it("'Estorno' está no filtro de tipo", async () => {
    render(pagina(RotaDeLancamentos));

    const filtro = (await screen.findAllByLabelText("Tipo"))[0]!;
    const opcoes = within(filtro)
      .getAllByRole("option")
      .map((o) => o.textContent);
    expect(opcoes).toContain("Estorno");
  });
});
