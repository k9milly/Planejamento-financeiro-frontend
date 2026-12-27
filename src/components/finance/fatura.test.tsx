/**
 * Testes da fatura do cartão (ADR-20, ADR-22; seções 24 e 28 da spec).
 *
 * Cada teste de regressão aqui guarda um defeito que já aconteceu de verdade:
 *  - com a fatura sem carregar, a tela mostrava outro número no lugar (o saldo
 *    de dezembro, ou `R$ 0,00`) em vez de dizer que não carregou;
 *  - a fatura era marcada "paga" uma vez por mês: pagou, comprou de novo, e o
 *    botão de pagar sumia para sempre com dinheiro em aberto (ADR-22).
 *
 * Como funcionam, em linguagem simples: `api.fatura` é trocada por uma versão
 * de mentira que devolve o que cada teste quer (uma fatura, um erro, ou nada
 * ainda). A tela é desenhada de verdade, num "navegador de mentira" (jsdom), e
 * o teste confere o que apareceu nela.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ErroApi, type Fatura } from "@/lib/api-client";
import type { Conta, Lancamento } from "@/lib/finance-data";
import { toast } from "@/lib/toast";
import { CartaoFaturaCard } from "./CartaoFaturaCard";
import { CartaoLinha } from "./CartaoLinha";
import { PagarFaturaDialog } from "./PagarFaturaDialog";

const cartao: Conta = {
  id: "1",
  nome: "Cartão Mercado Pago",
  cor: "#820ad1",
  tipo: "cartao_credito",
  diaFechamentoFatura: null,
  diaVencimentoFatura: 10,
  contaPagamentoPadraoId: "5",
};

const contaCorrente: Conta = {
  id: "5",
  nome: "Conta Corrente",
  cor: "#00aa00",
  tipo: "corrente",
  diaFechamentoFatura: null,
};
const outraConta: Conta = {
  id: "6",
  nome: "Poupança",
  cor: "#0000aa",
  tipo: "corrente",
  diaFechamentoFatura: null,
};
const contas: Conta[] = [outraConta, contaCorrente, cartao];

function fatura(extra: Partial<Fatura> = {}): Fatura {
  return {
    cartaoId: "1",
    ano: 2026,
    mes: 11,
    valorEmAberto: 30,
    totalComprometido: 30,
    totalPagoNoMes: 0,
    situacao: "pendente",
    pagamentos: [],
    diaVencimento: 10,
    ...extra,
  };
}

function pagamento(extra: Partial<Lancamento> = {}): Lancamento {
  return {
    id: "77",
    data: "2026-11-10",
    descricao: "Pagamento da fatura — Cartão Mercado Pago",
    valor: 100,
    tipo: "transferencia",
    contaId: "5",
    contaDestinoId: "1",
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
        contas={contas}
        onEditar={() => {}}
        onExcluir={() => {}}
        onPagar={() => {}}
      />
    </ul>
  );
}

const cardDoCartao = () => <CartaoFaturaCard cartao={cartao} ano={2026} mes={11} contas={contas} />;

const botaoPagar = () => screen.queryByRole("button", { name: "Pagar fatura" });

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

  it("pendente: mostra o valor e 'pendente', com o botão de pagar", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura());
    renderizar(linhaDoCartao());

    expect(await screen.findByText(/R\$\s30,00/)).toBeTruthy();
    expect(screen.getByText(/pendente/)).toBeTruthy();
    expect(botaoPagar()).toBeTruthy();
  });

  it("parcial: o botão continua, e o texto diz quanto foi pago e quanto falta", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(
      fatura({
        situacao: "parcial",
        valorEmAberto: 200,
        totalPagoNoMes: 100,
        pagamentos: [pagamento()],
      }),
    );
    renderizar(linhaDoCartao());

    expect(await screen.findByText(/R\$\s100,00 pagos · faltam R\$\s200,00/)).toBeTruthy();
    expect(botaoPagar()).toBeTruthy();
  });

  it("o caso do defeito: pagou tudo e comprou de novo → o botão VOLTA, com 'faltam'", async () => {
    // Antes (ADR-22): a fatura ficava "paga" para sempre e o botão sumia.
    vi.spyOn(api, "fatura").mockResolvedValue(
      fatura({
        situacao: "parcial",
        valorEmAberto: 45,
        totalPagoNoMes: 300,
        pagamentos: [pagamento({ valor: 300 })],
      }),
    );
    renderizar(linhaDoCartao());

    expect(await screen.findByText(/faltam R\$\s45,00/)).toBeTruthy();
    expect(botaoPagar()).toBeTruthy();
  });

  it("paga: mostra 'paga', esconde o botão e lista o pagamento com 'Desfazer'", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(
      fatura({
        situacao: "paga",
        valorEmAberto: 0,
        totalPagoNoMes: 100,
        pagamentos: [pagamento()],
      }),
    );
    renderizar(linhaDoCartao());

    expect(await screen.findByText(/• paga/)).toBeTruthy();
    expect(screen.queryByText(/pendente/)).toBeNull();
    expect(botaoPagar()).toBeNull();
    expect(screen.getByText("10/11 · R$ 100,00 · Conta Corrente")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Desfazer" })).toBeTruthy();
  });

  it("paga com crédito a favor: diz 'crédito de R$ X' e não deixa pagar", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(
      fatura({ situacao: "paga", valorEmAberto: -12, pagamentos: [pagamento()] }),
    );
    renderizar(linhaDoCartao());

    expect(await screen.findByText(/crédito de R\$\s12,00/)).toBeTruthy();
    expect(botaoPagar()).toBeNull();
  });

  it("sem valor: 'nada a pagar', sem botão", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ situacao: "sem_valor", valorEmAberto: 0 }));
    renderizar(linhaDoCartao());

    expect(await screen.findByText(/nada a pagar/)).toBeTruthy();
    expect(botaoPagar()).toBeNull();
  });

  it("sem valor com estorno maior que a fatura: mostra o crédito", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(
      fatura({ situacao: "sem_valor", valorEmAberto: -20 }),
    );
    renderizar(linhaDoCartao());

    expect(await screen.findByText(/crédito de R\$\s20,00/)).toBeTruthy();
    expect(botaoPagar()).toBeNull();
  });

  it("enquanto a fatura carrega, não mostra valor nenhum", () => {
    vi.spyOn(api, "fatura").mockReturnValue(new Promise(() => {}));
    renderizar(linhaDoCartao());

    expect(screen.getByText("Carregando fatura…")).toBeTruthy();
    expect(screen.queryByText(/R\$/)).toBeNull();
    expect(botaoPagar()).toBeNull();
  });

  it("quando a fatura falha, não mostra valor (nem R$ 0,00) e deixa tentar de novo", async () => {
    const buscar = vi.spyOn(api, "fatura").mockRejectedValue(erro404());
    renderizar(linhaDoCartao());

    expect(await screen.findByText("Não foi possível carregar a fatura.")).toBeTruthy();
    expect(screen.queryByText(/R\$/)).toBeNull();
    expect(botaoPagar()).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(buscar).toHaveBeenCalledTimes(2));
  });

  it("no celular a linha quebra em duas: o valor e o botão descem para a segunda linha", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura());
    const { container } = renderizar(linhaDoCartao());
    await screen.findByText(/R\$\s30,00/);

    const linha = container.querySelector("li > div") as HTMLElement;
    expect(linha.className).toContain("flex-wrap");
    // Abaixo de `sm`: ocupa a linha toda e vai para o fim; de `sm` para cima volta ao normal.
    const valor = screen.getByText(/R\$\s30,00/).closest("div.order-last") as HTMLElement;
    expect(valor.className).toContain("w-full");
    expect(valor.className).toContain("sm:order-none");
    expect(valor.className).toContain("sm:w-auto");
  });
});

describe("CartaoFaturaCard (Dashboard)", () => {
  it("mostra a fatura do mês escolhido", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura());
    renderizar(cardDoCartao());

    expect(await screen.findByText(/R\$\s30,00/)).toBeTruthy();
    expect(screen.getByText(/fatura de novembro/)).toBeTruthy();
    expect(screen.getByText(/pendente/)).toBeTruthy();
    expect(screen.getByText(/vence dia 10/)).toBeTruthy();
  });

  it("tem o botão 'Pagar fatura' (era o lugar onde ele nunca existiu)", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura());
    renderizar(cardDoCartao());

    await screen.findByText(/R\$\s30,00/);
    fireEvent.click(botaoPagar()!);
    expect(
      await screen.findByRole("heading", { name: /Pagar fatura — Cartão Mercado Pago/ }),
    ).toBeTruthy();
  });

  it("parcial: botão e 'pagos · faltam'", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(
      fatura({
        situacao: "parcial",
        valorEmAberto: 200,
        totalPagoNoMes: 100,
        pagamentos: [pagamento()],
      }),
    );
    renderizar(cardDoCartao());

    expect(await screen.findByText(/R\$\s100,00 pagos · faltam R\$\s200,00/)).toBeTruthy();
    expect(botaoPagar()).toBeTruthy();
  });

  it("paga: sem botão, e a lista de pagamentos mostra quem pagou", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(
      fatura({
        situacao: "paga",
        valorEmAberto: 0,
        totalPagoNoMes: 150,
        pagamentos: [
          pagamento(),
          pagamento({
            id: "78",
            data: "2026-11-15",
            valor: 50,
            tipo: "entrada",
            contaId: "1",
            descricao: "Pagamento da fatura — Cartão Mercado Pago (pago por Ana)",
          }),
        ],
      }),
    );
    renderizar(cardDoCartao());

    expect(await screen.findByText("10/11 · R$ 100,00 · Conta Corrente")).toBeTruthy();
    expect(screen.getByText("15/11 · R$ 50,00 · pago por Ana")).toBeTruthy();
    expect(botaoPagar()).toBeNull();
    expect(screen.getAllByRole("button", { name: "Desfazer" })).toHaveLength(2);
  });

  it("entrada de terceiro sem nome: 'pago por outra pessoa'", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(
      fatura({
        situacao: "paga",
        valorEmAberto: 0,
        pagamentos: [pagamento({ tipo: "entrada", contaId: "1", valor: 30 })],
      }),
    );
    renderizar(cardDoCartao());

    expect(await screen.findByText("10/11 · R$ 30,00 · pago por outra pessoa")).toBeTruthy();
  });

  it("'Desfazer' pede confirmação e apaga o lançamento do pagamento", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(
      fatura({ situacao: "paga", valorEmAberto: 0, pagamentos: [pagamento()] }),
    );
    const apagar = vi.spyOn(api, "excluirLancamento").mockResolvedValue(undefined);
    renderizar(cardDoCartao());

    fireEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    // Ainda não apagou: pediu confirmação.
    expect(apagar).not.toHaveBeenCalled();
    const confirmacao = await screen.findByRole("alertdialog");
    expect(within(confirmacao).getByText("Desfazer pagamento?")).toBeTruthy();

    fireEvent.click(within(confirmacao).getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(apagar).toHaveBeenCalledWith(2026, "77"));
  });

  it("cancelar a confirmação não apaga nada", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(
      fatura({ situacao: "paga", valorEmAberto: 0, pagamentos: [pagamento()] }),
    );
    const apagar = vi.spyOn(api, "excluirLancamento").mockResolvedValue(undefined);
    renderizar(cardDoCartao());

    fireEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    const confirmacao = await screen.findByRole("alertdialog");
    fireEvent.click(within(confirmacao).getByRole("button", { name: "Cancelar" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(apagar).not.toHaveBeenCalled();
  });

  it("com parcelas futuras, mostra o total comprometido ao lado da fatura", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ totalComprometido: 150 }));
    renderizar(cardDoCartao());

    await screen.findByText(/R\$\s30,00/);
    const linha = screen.getByText(/Total comprometido/);
    expect(linha.textContent).toMatch(/R\$\s150,00/);
    expect(linha.textContent).toMatch(/inclui parcelas futuras/);
  });

  it("sem parcelas futuras, não repete o valor: a linha some", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ totalComprometido: 30 }));
    renderizar(cardDoCartao());

    await screen.findByText(/R\$\s30,00/);
    expect(screen.queryByText(/Total comprometido/)).toBeNull();
  });

  it("quando a fatura falha, não mostra valor nenhum", async () => {
    vi.spyOn(api, "fatura").mockRejectedValue(erro404());
    renderizar(cardDoCartao());

    expect(await screen.findByText("Não foi possível carregar a fatura.")).toBeTruthy();
    expect(screen.queryByText(/R\$/)).toBeNull();
  });
});

describe("PagarFaturaDialog", () => {
  function dialogo(onFechar = () => {}, contasCorrentes = [contaCorrente]) {
    return (
      <PagarFaturaDialog
        cartao={cartao}
        ano={2026}
        mes={11}
        contasCorrentes={contasCorrentes}
        onFechar={onFechar}
      />
    );
  }

  const botaoConfirmar = () =>
    screen.getByRole("button", { name: "Confirmar pagamento" }) as HTMLButtonElement;
  const campoValor = () => screen.getByLabelText("Valor (R$)") as HTMLInputElement;
  const pagamentoCriado = pagamento({ valor: 30 });

  function digitarValor(texto: string) {
    fireEvent.change(campoValor(), { target: { value: texto } });
  }

  it("habilita 'Confirmar pagamento' com a fatura carregada e valor maior que zero", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ valorEmAberto: 30 }));
    renderizar(dialogo());

    expect(await screen.findByText(/Valor em aberto/)).toBeTruthy();
    expect(botaoConfirmar().disabled).toBe(false);
  });

  it("o valor já vem preenchido com o total em aberto", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ valorEmAberto: 1234.5 }));
    renderizar(dialogo());

    await screen.findByText(/Valor em aberto/);
    expect(campoValor().value).toBe("1234,50");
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
    expect(screen.queryByText(/R\$\s\d/)).toBeNull();
    expect(botaoConfirmar().disabled).toBe(true);
  });

  it("paga tudo, de uma conta minha (a padrão do cartão), e fecha o diálogo", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ valorEmAberto: 30 }));
    const pagar = vi.spyOn(api, "pagarFatura").mockResolvedValue(pagamentoCriado);
    const aoFechar = vi.fn();
    renderizar(dialogo(aoFechar, [outraConta, contaCorrente]));

    await screen.findByText(/Valor em aberto/);
    // A conta padrão do cartão (5) já vem marcada, mesmo não sendo a primeira da lista.
    expect((screen.getByLabelText(/De qual conta sai/) as HTMLSelectElement).value).toBe("5");
    fireEvent.click(botaoConfirmar());

    await waitFor(() => expect(aoFechar).toHaveBeenCalled());
    expect(pagar).toHaveBeenCalledWith(2026, "1", 11, {
      origem: "conta",
      valor: 30,
      contaPagamentoId: "5",
    });
  });

  it("o valor editado é o que vai no pedido, e mostra quanto resta", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ valorEmAberto: 300 }));
    const pagar = vi.spyOn(api, "pagarFatura").mockResolvedValue(pagamentoCriado);
    renderizar(dialogo());

    await screen.findByText(/Valor em aberto/);
    digitarValor("100");
    expect(screen.getByText(/Restam R\$\s200,00 depois deste pagamento/)).toBeTruthy();
    fireEvent.click(botaoConfirmar());

    await waitFor(() => expect(pagar).toHaveBeenCalled());
    expect(pagar.mock.calls[0]![3]).toMatchObject({ origem: "conta", valor: 100 });
  });

  it("aceita vírgula: '150,50' vira 150.5", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ valorEmAberto: 300 }));
    const pagar = vi.spyOn(api, "pagarFatura").mockResolvedValue(pagamentoCriado);
    renderizar(dialogo());

    await screen.findByText(/Valor em aberto/);
    digitarValor("150,50");
    fireEvent.click(botaoConfirmar());

    await waitFor(() => expect(pagar).toHaveBeenCalled());
    expect(pagar.mock.calls[0]![3]).toMatchObject({ valor: 150.5 });
  });

  it("valor maior que o em aberto: avisa ANTES de enviar e não deixa confirmar", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ valorEmAberto: 300 }));
    const pagar = vi.spyOn(api, "pagarFatura").mockResolvedValue(pagamentoCriado);
    renderizar(dialogo());

    await screen.findByText(/Valor em aberto/);
    digitarValor("301");

    expect(screen.getByRole("alert").textContent).toMatch(/maior que o que está em aberto/);
    expect(botaoConfirmar().disabled).toBe(true);
    fireEvent.click(botaoConfirmar());
    expect(pagar).not.toHaveBeenCalled();
  });

  it("valor zero, vazio ou texto: não deixa confirmar", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ valorEmAberto: 300 }));
    renderizar(dialogo());

    await screen.findByText(/Valor em aberto/);
    for (const ruim of ["0", "", "abc", "-5"]) {
      digitarValor(ruim);
      expect(botaoConfirmar().disabled, `"${ruim}"`).toBe(true);
    }
    digitarValor("10");
    expect(botaoConfirmar().disabled).toBe(false);
  });

  it("'Outra pessoa' manda origem terceiro, com o nome, e SEM conta de pagamento", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ valorEmAberto: 30 }));
    const pagar = vi.spyOn(api, "pagarFatura").mockResolvedValue(pagamentoCriado);
    renderizar(dialogo());

    await screen.findByText(/Valor em aberto/);
    fireEvent.click(screen.getByLabelText(/Outra pessoa/));
    expect(
      screen.getByText(/Entra como entrada do mês\. Nenhuma conta sua perde saldo\./),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Quem pagou\? \(opcional\)/), {
      target: { value: "Ana" },
    });
    fireEvent.click(botaoConfirmar());

    await waitFor(() => expect(pagar).toHaveBeenCalled());
    const dados = pagar.mock.calls[0]![3];
    expect(dados).toEqual({ origem: "terceiro", valor: 30, pagador: "Ana" });
    // O backend recusa (422) terceiro com conta de pagamento: nunca podem ir juntos.
    expect(dados).not.toHaveProperty("contaPagamentoId");
  });

  it("'Uma conta minha' não manda o nome do pagador, mesmo que tenha sido digitado antes", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ valorEmAberto: 30 }));
    const pagar = vi.spyOn(api, "pagarFatura").mockResolvedValue(pagamentoCriado);
    renderizar(dialogo());

    await screen.findByText(/Valor em aberto/);
    fireEvent.click(screen.getByLabelText(/Outra pessoa/));
    fireEvent.change(screen.getByLabelText(/Quem pagou\? \(opcional\)/), {
      target: { value: "Ana" },
    });
    fireEvent.click(screen.getByLabelText(/Uma conta minha/));
    fireEvent.click(botaoConfirmar());

    await waitFor(() => expect(pagar).toHaveBeenCalled());
    const dados = pagar.mock.calls[0]![3];
    expect(dados).toMatchObject({ origem: "conta", contaPagamentoId: "5" });
    expect(dados).not.toHaveProperty("pagador");
  });

  it("a data fica escondida; sem mexer, o pedido não leva data (vale o vencimento)", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ valorEmAberto: 30 }));
    const pagar = vi.spyOn(api, "pagarFatura").mockResolvedValue(pagamentoCriado);
    renderizar(dialogo());

    await screen.findByText(/Valor em aberto/);
    expect(screen.queryByLabelText("Data do pagamento")).toBeNull();
    expect(screen.getByText(/vencimento \(10\/11\)/)).toBeTruthy();
    fireEvent.click(botaoConfirmar());

    await waitFor(() => expect(pagar).toHaveBeenCalled());
    expect(pagar.mock.calls[0]![3]).not.toHaveProperty("data");
  });

  it("'mudar data' mostra o campo, limitado ao mês da fatura, e a data vai no pedido", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ valorEmAberto: 30 }));
    const pagar = vi.spyOn(api, "pagarFatura").mockResolvedValue(pagamentoCriado);
    renderizar(dialogo());

    await screen.findByText(/Valor em aberto/);
    fireEvent.click(screen.getByRole("button", { name: "mudar data" }));
    const campo = screen.getByLabelText("Data do pagamento") as HTMLInputElement;
    expect(campo.min).toBe("2026-11-01");
    expect(campo.max).toBe("2026-11-30");
    expect(campo.value).toBe("2026-11-10");

    fireEvent.change(campo, { target: { value: "2026-11-05" } });
    fireEvent.click(botaoConfirmar());

    await waitFor(() => expect(pagar).toHaveBeenCalled());
    expect(pagar.mock.calls[0]![3]).toMatchObject({ data: "2026-11-05" });
  });

  it("data fora do mês da fatura: avisa e não deixa confirmar", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ valorEmAberto: 30 }));
    renderizar(dialogo());

    await screen.findByText(/Valor em aberto/);
    fireEvent.click(screen.getByRole("button", { name: "mudar data" }));
    fireEvent.change(screen.getByLabelText("Data do pagamento"), {
      target: { value: "2026-12-02" },
    });

    expect(screen.getByRole("alert").textContent).toMatch(/precisa estar em 11\/2026/);
    expect(botaoConfirmar().disabled).toBe(true);
  });

  it("toque duplo não gera dois pagamentos: o botão desliga enquanto o pedido anda", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ valorEmAberto: 30 }));
    const pagar = vi.spyOn(api, "pagarFatura").mockReturnValue(new Promise(() => {}));
    renderizar(dialogo());

    await screen.findByText(/Valor em aberto/);
    fireEvent.click(botaoConfirmar());
    await waitFor(() => expect(botaoConfirmar().disabled).toBe(true));
    fireEvent.click(botaoConfirmar());

    expect(pagar).toHaveBeenCalledTimes(1);
  });

  it("erro do servidor: mostra a mensagem dele e NÃO fecha o diálogo", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ valorEmAberto: 30 }));
    vi.spyOn(api, "pagarFatura").mockRejectedValue(
      new ErroApi("Não há fatura em aberto para pagar neste mês.", 422),
    );
    const erro = vi.spyOn(toast, "error").mockReturnValue("t");
    const aoFechar = vi.fn();
    renderizar(dialogo(aoFechar));

    await screen.findByText(/Valor em aberto/);
    fireEvent.click(botaoConfirmar());

    await waitFor(() =>
      expect(erro).toHaveBeenCalledWith("Não há fatura em aberto para pagar neste mês."),
    );
    expect(aoFechar).not.toHaveBeenCalled();
  });

  it("sem conta corrente: avisa, e só deixa pagar como 'outra pessoa'", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ valorEmAberto: 30 }));
    renderizar(dialogo(() => {}, []));

    await screen.findByText(/Valor em aberto/);
    expect(screen.getByText(/ainda não tem conta corrente/)).toBeTruthy();
    expect(botaoConfirmar().disabled).toBe(true);

    fireEvent.click(screen.getByLabelText(/Outra pessoa/));
    expect(botaoConfirmar().disabled).toBe(false);
  });
});

describe("vencimento de um mês com dia diferente do atual (ADR-23)", () => {
  // O cartão diz dia 10 (o de hoje); a fatura deste mês vence dia 15.
  it("o card do Dashboard usa o dia da fatura", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ diaVencimento: 15 }));
    renderizar(cardDoCartao());

    expect(await screen.findByText(/vence dia 15/)).toBeTruthy();
    expect(screen.queryByText(/vence dia 10/)).toBeNull();
  });

  it("a janela de pagamento usa o dia da fatura", async () => {
    vi.spyOn(api, "fatura").mockResolvedValue(fatura({ diaVencimento: 15 }));
    renderizar(
      <PagarFaturaDialog
        cartao={cartao}
        ano={2026}
        mes={11}
        contasCorrentes={[contaCorrente]}
        onFechar={() => {}}
      />,
    );

    expect(await screen.findByText(/Data: vencimento \(15\/11\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "mudar data" }));
    expect((screen.getByLabelText("Data do pagamento") as HTMLInputElement).value).toBe(
      "2026-11-15",
    );
  });
});
