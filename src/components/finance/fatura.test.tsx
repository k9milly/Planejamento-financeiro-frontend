/**
 * Testes de regressão da fatura do cartão (ADR-20, seção 24 da spec).
 *
 * Cada teste aqui guarda um defeito que já aconteceu de verdade: com a fatura
 * sem carregar, a tela mostrava outro número no lugar (o saldo de dezembro, ou
 * `R$ 0,00`) em vez de dizer que não carregou.
 *
 * Como funcionam, em linguagem simples: `api.fatura` é trocada por uma versão
 * de mentira que devolve o que cada teste quer (uma fatura, um erro, ou nada
 * ainda). A tela é desenhada de verdade, num "navegador de mentira" (jsdom), e
 * o teste confere o que apareceu nela.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ErroApi, type Fatura } from "@/lib/api-client";
import type { Conta } from "@/lib/finance-data";
import { CartaoFaturaCard } from "./CartaoFaturaCard";
import { CartaoLinha } from "./CartaoLinha";
import { PagarFaturaDialog } from "./PagarFaturaDialog";

const cartao: Conta = {
  id: "1",
  nome: "Cartão Mercado Pago",
  cor: "#820ad1",
  tipo: "cartao_credito",
  diaVencimentoFatura: 10,
};

const contaCorrente: Conta = { id: "5", nome: "Conta Corrente", cor: "#00aa00", tipo: "corrente" };

function fatura(extra: Partial<Fatura> = {}): Fatura {
  return {
    cartaoId: "1",
    ano: 2026,
    mes: 11,
    valorEmAberto: 30,
    totalComprometido: 30,
    situacao: "pendente",
    lancamentoId: null,
    diaVencimento: 10,
    ...extra,
  };
}

/** O mesmo erro que o bug real produzia: a rota errada respondia 404. */
const erro404 = () => new ErroApi("Não encontrado.", 404);

function renderizar(tela: ReactElement) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={cliente}>{tela}</QueryClientProvider>);
}

function linhaDoCartao() {
  return (
    <ul>
      <CartaoLinha
        cartao={cartao}
        ano={2026}
        mes={11}
        onEditar={() => {}}
        onExcluir={() => {}}
        onPagar={() => {}}
      />
    </ul>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("CartaoLinha (Configurações → Contas)", () => {
  it("busca a fatura do cartão e do mês certos", async () => {
    const buscar = vi.spyOn(api, "fatura").mockResolvedValue(fatura());
    renderizar(linhaDoCartao());

    await screen.findByText(/R\$\s30,00/);
    expect(buscar).toHaveBeenCalledWith(2026, "1", 11);
  });

  it("mostra o valor da fatura e 'pendente', com o botão de pagar", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura());
    renderizar(linhaDoCartao());

    expect(await screen.findByText(/R\$\s30,00/)).toBeTruthy();
    expect(screen.getByText("pendente")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pagar fatura" })).toBeTruthy();
  });

  it("mostra 'paga' e esconde o botão de pagar quando a fatura vem paga", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ situacao: "pago", valorEmAberto: 0 }));
    renderizar(linhaDoCartao());

    expect(await screen.findByText("paga")).toBeTruthy();
    expect(screen.queryByText("pendente")).toBeNull();
    expect(screen.queryByRole("button", { name: "Pagar fatura" })).toBeNull();
  });

  it("enquanto a fatura carrega, não mostra valor nenhum", () => {
    vi.spyOn(api, "fatura").mockReturnValue(new Promise(() => {}));
    renderizar(linhaDoCartao());

    expect(screen.getByText("Carregando fatura…")).toBeTruthy();
    expect(screen.queryByText(/R\$/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Pagar fatura" })).toBeNull();
  });

  it("quando a fatura falha, não mostra valor (nem R$ 0,00) e deixa tentar de novo", async () => {
    const buscar = vi.spyOn(api, "fatura").mockRejectedValue(erro404());
    renderizar(linhaDoCartao());

    expect(await screen.findByText("Não foi possível carregar a fatura.")).toBeTruthy();
    expect(screen.queryByText(/R\$/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Pagar fatura" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(buscar).toHaveBeenCalledTimes(2));
  });
});

describe("CartaoFaturaCard (Dashboard)", () => {
  it("mostra a fatura do mês escolhido", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura());
    renderizar(<CartaoFaturaCard cartao={cartao} ano={2026} mes={11} />);

    expect(await screen.findByText(/R\$\s30,00/)).toBeTruthy();
    expect(screen.getByText(/fatura de novembro/)).toBeTruthy();
    expect(screen.getByText(/pendente/)).toBeTruthy();
    expect(screen.getByText(/vence dia 10/)).toBeTruthy();
  });

  it("com parcelas futuras, mostra o total comprometido ao lado da fatura", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ totalComprometido: 150 }));
    renderizar(<CartaoFaturaCard cartao={cartao} ano={2026} mes={11} />);

    await screen.findByText(/R\$\s30,00/);
    const linha = screen.getByText(/Total comprometido/);
    expect(linha.textContent).toMatch(/R\$\s150,00/);
    expect(linha.textContent).toMatch(/inclui parcelas futuras/);
  });

  it("sem parcelas futuras, não repete o valor: a linha some", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ totalComprometido: 30 }));
    renderizar(<CartaoFaturaCard cartao={cartao} ano={2026} mes={11} />);

    await screen.findByText(/R\$\s30,00/);
    expect(screen.queryByText(/Total comprometido/)).toBeNull();
  });

  it("quando a fatura falha, não mostra valor nenhum", async () => {
    vi.spyOn(api, "fatura").mockRejectedValue(erro404());
    renderizar(<CartaoFaturaCard cartao={cartao} ano={2026} mes={11} />);

    expect(await screen.findByText("Não foi possível carregar a fatura.")).toBeTruthy();
    expect(screen.queryByText(/R\$/)).toBeNull();
  });
});

describe("PagarFaturaDialog", () => {
  function dialogo(onFechar = () => {}) {
    return (
      <PagarFaturaDialog
        cartao={cartao}
        ano={2026}
        mes={11}
        contasCorrentes={[contaCorrente]}
        onFechar={onFechar}
      />
    );
  }

  const botaoConfirmar = () =>
    screen.getByRole("button", { name: "Confirmar pagamento" }) as HTMLButtonElement;

  it("habilita 'Confirmar pagamento' com a fatura carregada e valor maior que zero", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ valorEmAberto: 30 }));
    renderizar(dialogo());

    expect(await screen.findByText(/R\$\s30,00/)).toBeTruthy();
    expect(botaoConfirmar().disabled).toBe(false);
  });

  it("não deixa confirmar com valor zero e diz que não há nada em aberto", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ valorEmAberto: 0 }));
    renderizar(dialogo());

    expect(await screen.findByText("Nada em aberto neste mês.")).toBeTruthy();
    expect(botaoConfirmar().disabled).toBe(true);
  });

  it("não deixa confirmar enquanto a fatura carrega", () => {
    vi.spyOn(api, "fatura").mockReturnValue(new Promise(() => {}));
    renderizar(dialogo());

    expect(screen.getByText("Carregando fatura…")).toBeTruthy();
    expect(botaoConfirmar().disabled).toBe(true);
  });

  it("não deixa confirmar quando a fatura falha, e não mostra R$ 0,00", async () => {
    vi.spyOn(api, "fatura").mockRejectedValue(erro404());
    renderizar(dialogo());

    expect(await screen.findByText(/Não foi possível carregar a fatura\./)).toBeTruthy();
    expect(screen.queryByText(/R\$/)).toBeNull();
    expect(botaoConfirmar().disabled).toBe(true);
  });

  it("paga a fatura do mês certo, pela conta escolhida, e fecha o diálogo", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ valorEmAberto: 30 }));
    const pagar = vi.spyOn(api, "pagarFatura").mockResolvedValue({
      id: "9",
      data: "2026-11-10",
      descricao: "Pagamento de fatura",
      valor: 30,
      tipo: "transferencia",
      contaId: "5",
    });
    const aoFechar = vi.fn();
    renderizar(dialogo(aoFechar));

    await screen.findByText(/R\$\s30,00/);
    fireEvent.click(botaoConfirmar());

    await waitFor(() => expect(aoFechar).toHaveBeenCalled());
    expect(pagar).toHaveBeenCalledWith(2026, "1", 11, "5");
  });
});
