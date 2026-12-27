/**
 * Teste de contrato (ADR-20): toda chamada que o `api-client` faz precisa
 * existir no backend.
 *
 * Como funciona, em linguagem simples:
 *  1. o backend publica a lista de rotas que ele tem (`openapi.json`, cópia em
 *     `src/lib/contrato/`);
 *  2. aqui, cada função do `api` é chamada de mentira — o `fetch` é trocado
 *     por um que só anota "qual método, qual endereço" e devolve uma resposta
 *     vazia, sem rede nenhuma;
 *  3. cada endereço anotado é conferido contra a lista do backend.
 *
 * Este teste existe porque a fatura do cartão chamou `/fatura?mes=11` por
 * quase três meses, quando a rota é `/fatura/11`: cada lado estava certo
 * sozinho, e o erro morava na fronteira entre os dois.
 *
 * Quando o contrato mudar: o back exporta o `openapi.json` de novo, você
 * copia para `src/lib/contrato/openapi.json`, e este teste mostra o que quebrou.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api-client";
import openapi from "@/lib/contrato/openapi.json";

const rotasDoContrato = openapi.paths as Record<string, Record<string, unknown>>;

/** Transforma `/anos/{ano}/lancamentos` numa expressão que aceita qualquer valor no lugar de `{ano}`. */
function expressaoDaRota(modelo: string): RegExp {
  const literal = modelo.replace(/[.*+?^$()|[\]\\]/g, "\\$&");
  return new RegExp(`^${literal.replace(/\{[^}]+\}/g, "[^/]+")}$`);
}

/**
 * "ok" se alguma rota do contrato casa com o caminho **e** aceita o método.
 * Mais de uma rota pode casar (`/caixinhas/transferir` também parece
 * `/caixinhas/{id}`), por isso olha todas em vez de parar na primeira.
 */
function veredito(metodo: string, caminho: string): string {
  const casam = Object.entries(rotasDoContrato).filter(([modelo]) =>
    expressaoDaRota(modelo).test(caminho),
  );
  if (casam.length === 0) return "esse caminho não existe no backend";
  if (casam.some(([, operacoes]) => operacoes[metodo.toLowerCase()] !== undefined)) return "ok";
  const aceitos = casam.flatMap(([, operacoes]) => Object.keys(operacoes)).join(", ");
  return `o caminho existe, mas não aceita ${metodo} (aceita: ${aceitos})`;
}

/**
 * Um exemplo de chamada para cada função do `api`. Os valores não importam
 * (o backend nunca é chamado) — só precisam ter o tipo certo. Se alguém criar
 * uma função nova no `api-client` e esquecer de listá-la aqui, o TypeScript
 * reclama, e o último teste deste arquivo também.
 */
const exemplos: { [K in keyof typeof api]: () => unknown } = {
  login: () => api.login("a@b.com", "senha"),
  eu: () => api.eu(),
  atualizarEu: () => api.atualizarEu({ nome: "Ana" }),
  trocarEspacoAtual: () => api.trocarEspacoAtual("1"),
  renomearEspaco: () => api.renomearEspaco("1", "Casa"),
  listarMembrosEspaco: () => api.listarMembrosEspaco("1"),
  removerMembroEspaco: () => api.removerMembroEspaco("1", "2"),
  exportarEspaco: () => api.exportarEspaco("1"),
  apagarConta: () => api.apagarConta("senha"),
  resumo: () => api.resumo(2026),
  listarCategorias: () => api.listarCategorias(),
  criarCategoria: () => api.criarCategoria({ nome: "Mercado" }),
  atualizarCategoria: () => api.atualizarCategoria("1", { nome: "Mercado" }),
  excluirCategoria: () => api.excluirCategoria("1"),
  listarContas: () => api.listarContas(),
  criarConta: () => api.criarConta({ nome: "Nubank" }),
  atualizarConta: () => api.atualizarConta("1", { nome: "Nubank" }),
  excluirConta: () => api.excluirConta("1"),
  listarCiclosDeFatura: () => api.listarCiclosDeFatura("1"),
  desfazerMudancaDeDia: () => api.desfazerMudancaDeDia("1", "2"),
  listarLancamentos: () => api.listarLancamentos(2026, { mes: 11, tipo: "saida" }),
  criarLancamento: () =>
    api.criarLancamento(2026, {
      data: "2026-11-01",
      descricao: "Mercado",
      valor: 10,
      tipo: "saida",
      contaId: "1",
    }),
  atualizarLancamento: () =>
    api.atualizarLancamento(2026, "1", {
      data: "2026-11-01",
      descricao: "Mercado",
      valor: 10,
      tipo: "saida",
      contaId: "1",
    }),
  excluirLancamento: () => api.excluirLancamento(2026, "1"),
  listarGastosFixos: () => api.listarGastosFixos(2026),
  criarGastoFixo: () =>
    api.criarGastoFixo(2026, { descricao: "Aluguel", valor: 10, diaVencimento: 5, contaId: "1" }),
  atualizarGastoFixo: () => api.atualizarGastoFixo(2026, "1", { valor: 20 }),
  excluirGastoFixo: () => api.excluirGastoFixo(2026, "1"),
  pagarGastoFixo: () => api.pagarGastoFixo(2026, "1", 11),
  desfazerGastoFixo: () => api.desfazerGastoFixo(2026, "1", 11),
  fatura: () => api.fatura(2026, "1", 11),
  pagarFatura: () => api.pagarFatura(2026, "1", 11, { origem: "conta" }),
  listarWishlist: () => api.listarWishlist(2026),
  totalWishlist: () => api.totalWishlist(2026),
  criarDesejo: () =>
    api.criarDesejo(2026, { desejo: "Tênis", valor: 10, importancia: "alta", somar: true }),
  atualizarDesejo: () => api.atualizarDesejo(2026, "1", { comprado: true }),
  excluirDesejo: () => api.excluirDesejo(2026, "1"),
  metasAtivas: () => api.metasAtivas(),
  listarMetasPoupanca: () => api.listarMetasPoupanca(),
  criarMetaPoupanca: () => api.criarMetaPoupanca({ tipo: "mensal", valorAlvo: 10 }),
  excluirMetaPoupanca: () => api.excluirMetaPoupanca("1"),
  alertas: () => api.alertas(),
  previaImportacao: () => api.previaImportacao(2026, new File(["x"], "extrato.csv"), "csv"),
  confirmarImportacao: () => api.confirmarImportacao(2026, []),
  listarCaixinhas: () => api.listarCaixinhas("1"),
  criarCaixinha: () => api.criarCaixinha("1", { nome: "Viagem" }),
  atualizarCaixinha: () => api.atualizarCaixinha("1", "2", { nome: "Viagem" }),
  excluirCaixinha: () => api.excluirCaixinha("1", "2"),
  transferirCaixinha: () =>
    api.transferirCaixinha("1", { caixinhaOrigemId: "2", caixinhaDestinoId: "3", valor: 10 }),
  criarCompraParcelada: () =>
    api.criarCompraParcelada(2026, {
      descricao: "Sofá",
      contaId: "1",
      dataPrimeiraParcela: "2026-11-01",
      numeroParcelas: 2,
      temJuros: false,
      valorTotal: 60,
    }),
  excluirCompraParcelada: () => api.excluirCompraParcelada(2026, "1"),
};

const chamadas: { metodo: string; caminho: string; busca: string }[] = [];

beforeEach(() => {
  chamadas.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      chamadas.push({
        metodo: (init?.method ?? "GET").toUpperCase(),
        // `pathname` já separa a query string (`?mes=11`) do caminho.
        caminho: new URL(url).pathname,
        busca: new URL(url).search,
      });
      return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("contrato com o backend (openapi.json)", () => {
  it.each(Object.entries(exemplos))(
    "api.%s chama uma rota que o backend tem",
    async (_nome, chamar) => {
      try {
        await chamar();
      } catch {
        // A resposta falsa é `{}`, e várias funções tentam ler campos dela
        // depois da chamada. Esse erro não interessa: o endereço já foi anotado.
      }

      expect(chamadas).toHaveLength(1);
      const { metodo, caminho } = chamadas[0]!;
      expect(veredito(metodo, caminho), `${metodo} ${caminho}`).toBe("ok");
    },
  );

  it("toda função do api tem um exemplo neste arquivo", () => {
    expect(Object.keys(exemplos).sort()).toEqual(Object.keys(api).sort());
  });
});

describe("filtros da lista de lançamentos (seção 23)", () => {
  /** Os parâmetros de consulta que o backend aceita em `GET /anos/{ano}/lancamentos`. */
  const operacao = rotasDoContrato["/anos/{ano}/lancamentos"]?.["get"] as {
    parameters: { name: string; in: string }[];
  };
  const parametrosDoBackend = operacao.parameters
    .filter((p) => p.in === "query")
    .map((p) => p.name);

  async function consulta(filtros?: Parameters<typeof api.listarLancamentos>[1]) {
    chamadas.length = 0;
    try {
      await api.listarLancamentos(2026, filtros);
    } catch {
      // A resposta falsa é `{}` e a função tenta ler uma lista dela; o endereço já foi anotado.
    }
    return new URLSearchParams(chamadas[0]!.busca);
  }

  it("todo filtro que a tela manda existe no backend, no formato que ele espera", async () => {
    const params = await consulta({
      mes: 11,
      tipo: "saida",
      categoriaId: "3",
      contaId: "7",
      formaPagamento: "nao_informado",
      parcelado: true,
      valorMin: 10.5,
      valorMax: 99,
    });

    for (const nome of params.keys()) expect(parametrosDoBackend, nome).toContain(nome);
    expect(Object.fromEntries(params)).toEqual({
      mes: "11",
      tipo: "saida",
      categoria_id: "3",
      conta_id: "7",
      forma_pagamento: "nao_informado",
      parcelado: "true",
      // Decimal como texto, com duas casas.
      valor_min: "10.50",
      valor_max: "99.00",
    });
  });

  it("sem filtros, não manda parâmetro nenhum", async () => {
    expect([...(await consulta()).keys()]).toEqual([]);
  });

  it("valor mínimo zero é enviado (zero é um filtro, não 'sem limite')", async () => {
    expect((await consulta({ valorMin: 0 })).get("valor_min")).toBe("0.00");
  });

  it("'só parceladas' desligado não manda parcelado=false", async () => {
    expect((await consulta({ parcelado: false })).has("parcelado")).toBe(false);
  });
});
