/**
 * Formulário de conta com os dias do cartão (ADR-23, 17a).
 *
 * O que estes testes guardam, em linguagem simples:
 *  - mudar um dia pergunta "a partir de qual fatura?", e o pedido leva (ou não)
 *    `vigente_desde` conforme a resposta;
 *  - cartão com mudanças registradas não oferece "corrigir desde o início", que
 *    o servidor recusaria;
 *  - editar só o nome não manda dia nenhum (num cartão com histórico, o servidor
 *    recusaria o pedido inteiro);
 *  - a mensagem de um 422 é a do servidor.
 *
 * Como funcionam: a `api` é trocada por uma versão de mentira, a tela é
 * desenhada num "navegador de mentira" (jsdom) e o teste confere o que apareceu
 * e o que foi enviado. O "hoje" é fixado em 26/12/2026, para a "fatura do mês
 * seguinte" ser sempre janeiro de 2027.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useContas } from "@/hooks/useContas";
import { api, ErroApi, type CicloFatura } from "@/lib/api-client";
import type { Conta } from "@/lib/finance-data";
import { toast } from "@/lib/toast";
import { ContaDialog } from "./ContaDialog";

const cartao: Conta = {
  id: "4",
  nome: "Mercado Pago",
  cor: "#009ee3",
  tipo: "cartao_credito",
  diaVencimentoFatura: 10,
  diaFechamentoFatura: null,
};
const corrente: Conta = {
  id: "3",
  nome: "Nubank",
  cor: "#8a05be",
  tipo: "corrente",
  diaFechamentoFatura: null,
};

const base: CicloFatura = {
  id: null,
  vigenteDesde: null,
  diaVencimento: 10,
  diaFechamento: null,
};
const mudanca: CicloFatura = {
  id: "12",
  vigenteDesde: "2027-03",
  diaVencimento: 2,
  diaFechamento: 25,
};

function renderizar(tela: ReactElement) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={cliente}>{tela}</QueryClientProvider>);
}

const fechar = vi.fn();
const abrir = (conta?: Conta) => renderizar(<ContaDialog conta={conta} onFechar={fechar} />);

const campoVencimento = () => screen.getByLabelText("Dia de vencimento") as HTMLInputElement;
const campoFechamento = () =>
  screen.getByLabelText("Dia de fechamento da fatura") as HTMLInputElement;
const digitar = (campo: HTMLElement, valor: string) =>
  fireEvent.change(campo, { target: { value: valor } });
const salvar = () => fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
const pergunta = () => screen.queryByText("A partir de qual fatura esses dias valem?");
const corrigirDesdeOInicio = () => screen.queryByRole("radio", { name: /Corrigir desde o início/ });
const itensDoHistorico = async () =>
  within(await screen.findByRole("list", { name: "Histórico dos dias" })).getAllByRole("listitem");

let atualizar: ReturnType<typeof vi.fn>;
let criar: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 26, 12));
  atualizar = vi.spyOn(api, "atualizarConta").mockResolvedValue(cartao) as never;
  criar = vi.spyOn(api, "criarConta").mockResolvedValue(cartao) as never;
  vi.spyOn(api, "listarCiclosDeFatura").mockResolvedValue([base]);
});

afterEach(() => {
  fechar.mockReset();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("cadastro de cartão", () => {
  function abrirNovoCartao() {
    abrir();
    digitar(screen.getByLabelText("Nome"), "Inter");
    digitar(screen.getByLabelText("Tipo"), "cartao_credito");
  }

  it("o fechamento é opcional: vazio, não vai no pedido", async () => {
    abrirNovoCartao();
    salvar();

    await waitFor(() => expect(criar).toHaveBeenCalled());
    expect(criar.mock.calls[0]![0]).toMatchObject({ diaVencimentoFatura: 10 });
    expect(criar.mock.calls[0]![0]).not.toHaveProperty("diaFechamentoFatura");
  });

  it("preenchido, vai no pedido, sem perguntar 'a partir de quando'", async () => {
    abrirNovoCartao();
    digitar(campoVencimento(), "2");
    digitar(campoFechamento(), "25");
    expect(pergunta()).toBeNull();
    salvar();

    await waitFor(() => expect(criar).toHaveBeenCalled());
    expect(criar.mock.calls[0]![0]).toMatchObject({
      diaVencimentoFatura: 2,
      diaFechamentoFatura: 25,
    });
    expect(criar.mock.calls[0]![0]).not.toHaveProperty("vigenteDesde");
  });

  it("dia fora de 1–31 não é enviado", () => {
    const erro = vi.spyOn(toast, "error").mockReturnValue("t");
    abrirNovoCartao();
    digitar(campoFechamento(), "32");
    salvar();

    expect(erro).toHaveBeenCalledWith("O dia de fechamento vai de 1 a 31.");
    expect(criar).not.toHaveBeenCalled();
  });

  it("conta corrente não tem os campos de dia", () => {
    abrir();
    expect(screen.queryByLabelText("Dia de vencimento")).toBeNull();
    expect(screen.queryByLabelText("Dia de fechamento da fatura")).toBeNull();
  });
});

describe("mudar os dias de um cartão que já existe", () => {
  it("só pergunta 'a partir de qual fatura' quando um dia muda", () => {
    abrir(cartao);
    expect(pergunta()).toBeNull();
    digitar(screen.getByLabelText("Nome"), "Outro nome");
    expect(pergunta()).toBeNull();

    digitar(campoVencimento(), "15");
    expect(pergunta()).toBeTruthy();
    digitar(campoVencimento(), "10");
    expect(pergunta()).toBeNull();
  });

  it("por padrão vale a partir da fatura do mês seguinte (vira o ano)", async () => {
    abrir(cartao);
    digitar(campoVencimento(), "15");
    salvar();

    await waitFor(() => expect(atualizar).toHaveBeenCalled());
    expect(atualizar).toHaveBeenCalledWith("4", {
      nome: "Mercado Pago",
      cor: "#009ee3",
      tipo: "cartao_credito",
      diaVencimentoFatura: 15,
      vigenteDesde: "2027-01",
    });
    await waitFor(() => expect(fechar).toHaveBeenCalled());
  });

  it("dá para escolher outra fatura", async () => {
    abrir(cartao);
    digitar(campoFechamento(), "25");
    digitar(screen.getByLabelText("Primeira fatura com os dias novos"), "2027-03");
    salvar();

    await waitFor(() => expect(atualizar).toHaveBeenCalled());
    const dados = atualizar.mock.calls[0]![1];
    expect(dados).toMatchObject({ diaFechamentoFatura: 25, vigenteDesde: "2027-03" });
    // Só o que mudou: o vencimento o servidor copia.
    expect(dados).not.toHaveProperty("diaVencimentoFatura");
  });

  it("'corrigir desde o início' envia o pedido SEM vigenteDesde", async () => {
    abrir(cartao);
    digitar(campoVencimento(), "15");
    await waitFor(() => expect(corrigirDesdeOInicio()).toBeTruthy());
    fireEvent.click(corrigirDesdeOInicio()!);
    salvar();

    await waitFor(() => expect(atualizar).toHaveBeenCalled());
    const dados = atualizar.mock.calls[0]![1];
    expect(dados).toMatchObject({ diaVencimentoFatura: 15 });
    expect(dados).not.toHaveProperty("vigenteDesde");
  });

  it("com mudanças registradas, 'corrigir desde o início' não aparece", async () => {
    vi.spyOn(api, "listarCiclosDeFatura").mockResolvedValue([base, mudanca]);
    abrir(cartao);
    await itensDoHistorico();
    digitar(campoVencimento(), "15");

    expect(pergunta()).toBeTruthy();
    expect(corrigirDesdeOInicio()).toBeNull();
    salvar();
    await waitFor(() => expect(atualizar).toHaveBeenCalled());
    expect(atualizar.mock.calls[0]![1]).toHaveProperty("vigenteDesde", "2027-01");
  });

  it("sem conseguir carregar o histórico, não oferece 'corrigir desde o início'", async () => {
    vi.spyOn(api, "listarCiclosDeFatura").mockRejectedValue(new ErroApi("Falhou.", 500));
    abrir(cartao);
    await screen.findByText(/Não foi possível carregar o histórico/);
    digitar(campoVencimento(), "15");

    expect(corrigirDesdeOInicio()).toBeNull();
  });

  it("tirar o fechamento manda null, explicitamente", async () => {
    abrir({ ...cartao, diaFechamentoFatura: 3 });
    digitar(campoFechamento(), "");
    salvar();

    await waitFor(() => expect(atualizar).toHaveBeenCalled());
    expect(atualizar.mock.calls[0]![1]).toHaveProperty("diaFechamentoFatura", null);
  });

  it("editar só o nome não manda dia nenhum nem vigenteDesde", async () => {
    abrir(cartao);
    digitar(screen.getByLabelText("Nome"), "MP");
    salvar();

    await waitFor(() => expect(atualizar).toHaveBeenCalled());
    expect(atualizar.mock.calls[0]![1]).toEqual({
      nome: "MP",
      cor: "#009ee3",
      tipo: "cartao_credito",
    });
  });

  it("cartão que vira conta corrente tira os dois dias", async () => {
    abrir({ ...cartao, diaFechamentoFatura: 3 });
    digitar(screen.getByLabelText("Tipo"), "corrente");
    expect(pergunta()).toBeNull();
    salvar();

    await waitFor(() => expect(atualizar).toHaveBeenCalled());
    expect(atualizar.mock.calls[0]![1]).toMatchObject({
      tipo: "corrente",
      diaVencimentoFatura: null,
      diaFechamentoFatura: null,
    });
  });

  it("conta corrente que vira cartão manda o vencimento, sem perguntar 'a partir de quando'", async () => {
    abrir(corrente);
    digitar(screen.getByLabelText("Tipo"), "cartao_credito");
    expect(pergunta()).toBeNull();
    salvar();

    await waitFor(() => expect(atualizar).toHaveBeenCalled());
    const dados = atualizar.mock.calls[0]![1];
    expect(dados).toMatchObject({ tipo: "cartao_credito", diaVencimentoFatura: 10 });
    expect(dados).not.toHaveProperty("vigenteDesde");
  });

  it("422: mostra a mensagem do servidor e mantém o formulário aberto", async () => {
    const detail = "A fatura de 01/2027 fecharia antes da fatura anterior.";
    atualizar.mockRejectedValue(new ErroApi(detail, 422));
    const erro = vi.spyOn(toast, "error").mockReturnValue("t");
    abrir(cartao);
    digitar(campoFechamento(), "25");
    salvar();

    await waitFor(() => expect(erro).toHaveBeenCalledWith(detail));
    expect(fechar).not.toHaveBeenCalled();
    expect(campoFechamento().value).toBe("25");
  });
});

describe("histórico dos dias", () => {
  it("lista do mais antigo ao mais novo; só as mudanças têm 'Desfazer'", async () => {
    vi.spyOn(api, "listarCiclosDeFatura").mockResolvedValue([base, mudanca]);
    abrir(cartao);
    const itens = await itensDoHistorico();

    expect(itens[0]!.textContent).toBe("Desde o início: sem dia de fechamento, vence dia 10");
    expect(itens[1]!.textContent).toContain("A partir de mar/2027: fecha dia 25, vence dia 2");
    expect(within(itens[0]!).queryByRole("button")).toBeNull();
    expect(within(itens[1]!).getByRole("button", { name: "Desfazer" })).toBeTruthy();
  });

  /** Como a página usa: a conta vem de `useContas`, e muda depois de desfazer. */
  function ComContaViva() {
    const { data } = useContas();
    const conta = data?.find((c) => c.id === "4");
    return conta ? <ContaDialog conta={conta} onFechar={fechar} /> : null;
  }

  it("desfazer pede confirmação, apaga, recarrega a lista e atualiza os campos", async () => {
    let desfeito = false;
    vi.spyOn(api, "listarContas").mockImplementation(async () => [
      { ...cartao, diaVencimentoFatura: desfeito ? 10 : 2 },
    ]);
    vi.spyOn(api, "listarCiclosDeFatura").mockImplementation(async () =>
      desfeito ? [base] : [base, mudanca],
    );
    const apagar = vi.spyOn(api, "desfazerMudancaDeDia").mockImplementation(async () => {
      desfeito = true;
    });
    renderizar(<ComContaViva />);

    fireEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    const confirmacao = await screen.findByRole("alertdialog");
    expect(apagar).not.toHaveBeenCalled();
    fireEvent.click(within(confirmacao).getByRole("button", { name: "Desfazer" }));

    await waitFor(() => expect(apagar).toHaveBeenCalledWith("4", "12"));
    await waitFor(async () => expect(await itensDoHistorico()).toHaveLength(1));
    await waitFor(() => expect(campoVencimento().value).toBe("10"));
    expect(pergunta()).toBeNull();
  });

  it("cancelar a confirmação não apaga", async () => {
    vi.spyOn(api, "listarCiclosDeFatura").mockResolvedValue([base, mudanca]);
    const apagar = vi.spyOn(api, "desfazerMudancaDeDia").mockResolvedValue(undefined);
    abrir(cartao);
    fireEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar", hidden: false }));

    expect(apagar).not.toHaveBeenCalled();
  });

  it("422 ao desfazer: mostra o detail e a confirmação continua aberta", async () => {
    const detail = "Apagar essa mudança deixaria o histórico inconsistente.";
    vi.spyOn(api, "listarCiclosDeFatura").mockResolvedValue([base, mudanca]);
    vi.spyOn(api, "desfazerMudancaDeDia").mockRejectedValue(new ErroApi(detail, 422));
    const erro = vi.spyOn(toast, "error").mockReturnValue("t");
    abrir(cartao);
    fireEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    const confirmacao = await screen.findByRole("alertdialog");
    fireEvent.click(within(confirmacao).getByRole("button", { name: "Desfazer" }));

    await waitFor(() => expect(erro).toHaveBeenCalledWith(detail));
    expect(screen.queryByRole("alertdialog")).toBeTruthy();
  });
});
