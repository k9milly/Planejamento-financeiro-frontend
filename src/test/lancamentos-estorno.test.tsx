/**
 * Formulário de "Novo lançamento" com o tipo Estorno (ADR-21, seção 27 da spec).
 *
 * Como funciona, em linguagem simples: a página de Lançamentos é desenhada de
 * verdade num "navegador de mentira" (jsdom), e a `api` é trocada por versões que
 * devolvem contas, categorias e lançamentos combinados aqui. O teste abre o
 * formulário, escolhe "Estorno" e confere o que aparece e o que seria enviado.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PeriodProvider } from "@/components/finance/period-context";
import { api } from "@/lib/api-client";
import { MONTHS, type Categoria, type Conta } from "@/lib/finance-data";
import { toast } from "@/lib/toast";
import { Route } from "@/routes/lancamentos";

// A moldura da página (menu, topo) precisa do roteador completo, que não é o que
// se testa aqui: só o conteúdo e o botão "Novo Lançamento".
vi.mock("@/components/finance/AppShell", () => ({
  AppShell: ({ children, actions }: { children: ReactNode; actions?: ReactNode }) => (
    <div>
      {actions}
      {children}
    </div>
  ),
}));

const contas: Conta[] = [
  { id: "3", nome: "Nubank", cor: "#80f", tipo: "corrente", diaFechamentoFatura: null },
  {
    id: "4",
    nome: "Mercado Pago",
    cor: "#09f",
    tipo: "cartao_credito",
    diaFechamentoFatura: null,
    diaVencimentoFatura: 10,
  },
];
const categorias: Categoria[] = [
  { id: "7", nome: "Vestuário", cor: "#a0a", ativa: true },
  { id: "8", nome: "Mercado", cor: "#0a0", ativa: true },
];

function Pagina() {
  const Componente = Route.options.component as () => ReactNode;
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={cliente}>
      <PeriodProvider>
        <Componente />
      </PeriodProvider>
    </QueryClientProvider>
  );
}

async function abrirFormulario() {
  render(<Pagina />);
  const botao = await screen.findByRole("button", { name: /Novo Lançamento/ });
  await waitFor(() => expect((botao as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(botao);
  return await screen.findByRole("dialog");
}

const escolherTipo = (dialogo: HTMLElement, tipo: string) =>
  fireEvent.change(within(dialogo).getByLabelText("Tipo"), { target: { value: tipo } });

beforeEach(() => {
  vi.spyOn(Route, "useSearch").mockReturnValue({});
  vi.spyOn(api, "listarContas").mockResolvedValue(contas);
  vi.spyOn(api, "listarCategorias").mockResolvedValue(categorias);
  vi.spyOn(api, "listarLancamentos").mockResolvedValue([]);
  vi.spyOn(api, "listarCaixinhas").mockResolvedValue([]);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("formulário com o tipo Estorno", () => {
  it("'Estorno' está na lista de tipos", async () => {
    const dialogo = await abrirFormulario();
    const opcoes = within(within(dialogo).getByLabelText("Tipo")).getAllByRole("option");
    expect(opcoes.map((o) => o.textContent)).toContain("Estorno");
  });

  it("'Onde o estorno entra' separa contas e cartões em dois grupos", async () => {
    const dialogo = await abrirFormulario();
    escolherTipo(dialogo, "estorno");

    const onde = within(dialogo).getByLabelText("Onde o estorno entra");
    const grupos = onde.querySelectorAll("optgroup");
    expect([...grupos].map((g) => g.label)).toEqual(["Contas", "Cartões de crédito"]);
    expect([...grupos[0]!.querySelectorAll("option")].map((o) => o.textContent)).toEqual([
      "Nubank",
    ]);
    expect([...grupos[1]!.querySelectorAll("option")].map((o) => o.textContent)).toEqual([
      "Mercado Pago",
    ]);
  });

  it("não mostra forma de pagamento, parcelamento nem caixinha", async () => {
    const dialogo = await abrirFormulario();
    // Antes de escolher estorno, a saída mostra a forma de pagamento.
    expect(within(dialogo).queryByLabelText("Forma de pagamento")).toBeTruthy();

    escolherTipo(dialogo, "estorno");
    expect(within(dialogo).queryByLabelText("Forma de pagamento")).toBeNull();
    expect(within(dialogo).queryByText("Parcelar")).toBeNull();
    expect(within(dialogo).queryByLabelText(/Caixinha/)).toBeNull();
  });

  it("escolher um cartão mostra 'Abate da fatura de {mês}', do mês da data do estorno", async () => {
    const dialogo = await abrirFormulario();
    escolherTipo(dialogo, "estorno");
    expect(within(dialogo).queryByText(/Abate da fatura/)).toBeNull();

    fireEvent.change(within(dialogo).getByLabelText("Data"), { target: { value: "2026-03-20" } });
    fireEvent.change(within(dialogo).getByLabelText("Onde o estorno entra"), {
      target: { value: "4" },
    });

    expect(
      within(dialogo).getByText(`Abate da fatura de ${MONTHS[2]!.toLowerCase()}`),
    ).toBeTruthy();

    // Numa conta corrente, o aviso some: não há fatura.
    fireEvent.change(within(dialogo).getByLabelText("Onde o estorno entra"), {
      target: { value: "3" },
    });
    expect(within(dialogo).queryByText(/Abate da fatura/)).toBeNull();
  });

  it("a categoria começa vazia e a frase explica que o valor sai do gasto dela", async () => {
    const dialogo = await abrirFormulario();
    escolherTipo(dialogo, "estorno");

    const categoria = within(dialogo).getByLabelText("Categoria") as HTMLSelectElement;
    expect(categoria.value).toBe("");
    expect(within(dialogo).getByText("O valor sai do gasto desta categoria.")).toBeTruthy();
  });

  it("sem categoria, não envia e diz por quê", async () => {
    const criar = vi.spyOn(api, "criarLancamento");
    const erro = vi.spyOn(toast, "error").mockReturnValue("t");
    const dialogo = await abrirFormulario();
    escolherTipo(dialogo, "estorno");
    fireEvent.change(within(dialogo).getByLabelText("Descrição"), {
      target: { value: "Devolução da blusa" },
    });
    fireEvent.change(within(dialogo).getByLabelText("Valor (R$)"), { target: { value: "100" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Salvar" }));

    expect(erro).toHaveBeenCalledWith(expect.stringMatching(/categoria do estorno/));
    expect(criar).not.toHaveBeenCalled();
  });

  it("envia tipo estorno, na conta e categoria escolhidas, SEM forma de pagamento", async () => {
    const criar = vi.spyOn(api, "criarLancamento").mockResolvedValue({
      id: "1",
      data: "2026-12-22",
      descricao: "Devolução da blusa",
      valor: 100,
      tipo: "estorno",
      contaId: "4",
    });
    const dialogo = await abrirFormulario();
    escolherTipo(dialogo, "estorno");
    fireEvent.change(within(dialogo).getByLabelText("Descrição"), {
      target: { value: "Devolução da blusa" },
    });
    fireEvent.change(within(dialogo).getByLabelText("Valor (R$)"), { target: { value: "100" } });
    fireEvent.change(within(dialogo).getByLabelText("Onde o estorno entra"), {
      target: { value: "4" },
    });
    fireEvent.change(within(dialogo).getByLabelText("Categoria"), { target: { value: "7" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Salvar" }));

    await waitFor(() => expect(criar).toHaveBeenCalled());
    const [ano, dados] = criar.mock.calls[0]!;
    expect(ano).toBeTypeOf("number");
    expect(dados).toMatchObject({
      tipo: "estorno",
      valor: 100,
      contaId: "4",
      categoriaId: "7",
      descricao: "Devolução da blusa",
    });
    // O backend recusa (422) forma de pagamento, caixinha e destino num estorno.
    expect(dados).not.toHaveProperty("formaPagamento");
    expect(dados).not.toHaveProperty("caixinhaId");
    expect(dados).not.toHaveProperty("destino");
    expect(dados).not.toHaveProperty("contaDestinoId");
  });

  it("voltar para Saída devolve a categoria padrão e a forma de pagamento", async () => {
    const dialogo = await abrirFormulario();
    escolherTipo(dialogo, "estorno");
    escolherTipo(dialogo, "saida");

    expect((within(dialogo).getByLabelText("Categoria") as HTMLSelectElement).value).toBe("7");
    expect(within(dialogo).getByLabelText("Forma de pagamento")).toBeTruthy();
    expect(within(dialogo).getByLabelText("Conta")).toBeTruthy();
  });
});
