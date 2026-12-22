/**
 * Leitura e escrita do contrato novo do ADR-21 (estorno) e do ADR-22 (fatura):
 * o que o `api-client` entende da resposta do servidor e o que ele manda.
 *
 * O `fetch` é trocado por um que devolve o que cada teste quer e anota o corpo
 * enviado, sem rede nenhuma. As respostas têm o mesmo formato do `openapi.json`.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api-client";
import openapi from "@/lib/contrato/openapi.json";

type Esquema = { properties: Record<string, unknown> };
const esquemas = openapi.components.schemas as unknown as Record<string, Esquema>;

function responder(corpo: unknown) {
  const enviados: { caminho: string; corpo: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      enviados.push({
        caminho: new URL(url).pathname,
        corpo: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      });
      return new Response(JSON.stringify(corpo), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }),
  );
  return enviados;
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const lancamentoOut = (extra: Record<string, unknown> = {}) => ({
  id: 77,
  ano_id: 1,
  mes: 11,
  data: "2026-11-10",
  valor: "100.00",
  tipo: "transferencia",
  conta_id: 5,
  conta_destino_id: 1,
  destino: null,
  categoria_id: null,
  forma_pagamento: null,
  caixinha_id: null,
  caixinha_destino_id: null,
  descricao: "Pagamento da fatura — Cartão",
  ...extra,
});

describe("fatura (ADR-22)", () => {
  it("lê a situação nova, o total pago e os pagamentos do mês", async () => {
    responder({
      cartao_id: 1,
      ano: 2026,
      mes: 11,
      valor_em_aberto: "200.00",
      total_comprometido: "260.00",
      total_pago_no_mes: "100.00",
      situacao: "parcial",
      pagamentos: [lancamentoOut()],
      dia_vencimento: 10,
    });

    const fatura = await api.fatura(2026, "1", 11);

    expect(fatura).toMatchObject({
      valorEmAberto: 200,
      totalComprometido: 260,
      totalPagoNoMes: 100,
      situacao: "parcial",
    });
    expect(fatura.pagamentos).toHaveLength(1);
    expect(fatura.pagamentos[0]).toMatchObject({ id: "77", valor: 100, tipo: "transferencia" });
    // O campo que foi removido do contrato não pode reaparecer.
    expect(fatura).not.toHaveProperty("lancamentoId");
  });

  it("valor em aberto negativo é crédito a favor, não zero", async () => {
    responder({
      cartao_id: 1,
      ano: 2026,
      mes: 11,
      valor_em_aberto: "-12.00",
      total_comprometido: "-12.00",
      total_pago_no_mes: "0.00",
      situacao: "sem_valor",
      pagamentos: [],
      dia_vencimento: 10,
    });

    expect((await api.fatura(2026, "1", 11)).valorEmAberto).toBe(-12);
  });

  it("'Uma conta minha': manda origem conta, valor como texto e a conta de pagamento", async () => {
    const enviados = responder(lancamentoOut());
    await api.pagarFatura(2026, "1", 11, {
      origem: "conta",
      valor: 100,
      contaPagamentoId: "5",
      data: "2026-11-05",
    });

    expect(enviados[0]!.caminho).toBe("/anos/2026/cartoes/1/fatura/11/pagar");
    expect(enviados[0]!.corpo).toEqual({
      origem: "conta",
      valor: "100.00",
      conta_pagamento_id: 5,
      data: "2026-11-05",
    });
  });

  it("'Outra pessoa': manda origem terceiro e o nome, nunca a conta de pagamento", async () => {
    const enviados = responder(lancamentoOut({ tipo: "entrada" }));
    await api.pagarFatura(2026, "1", 11, {
      origem: "terceiro",
      valor: 50,
      // Mesmo que alguém passe a conta, ela não vai: o backend recusaria (422).
      contaPagamentoId: "5",
      pagador: "  Ana ",
    });

    expect(enviados[0]!.corpo).toEqual({ origem: "terceiro", valor: "50.00", pagador: "Ana" });
  });

  it("'conta' nunca leva o nome do pagador, e nome em branco não vai", async () => {
    const enviados = responder(lancamentoOut());
    await api.pagarFatura(2026, "1", 11, {
      origem: "conta",
      pagador: "Ana",
      contaPagamentoId: "5",
    });
    expect(enviados[0]!.corpo).toEqual({ origem: "conta", conta_pagamento_id: 5 });

    await api.pagarFatura(2026, "1", 11, { origem: "terceiro", pagador: "   " });
    expect(enviados[1]!.corpo).toEqual({ origem: "terceiro" });
  });

  it("todo campo enviado existe em FaturaPagar, no openapi do backend", async () => {
    const enviados = responder(lancamentoOut());
    await api.pagarFatura(2026, "1", 11, {
      origem: "conta",
      valor: 1,
      contaPagamentoId: "5",
      data: "2026-11-05",
    });
    await api.pagarFatura(2026, "1", 11, { origem: "terceiro", valor: 1, pagador: "Ana" });

    const aceitos = Object.keys(esquemas["FaturaPagar"]!.properties);
    for (const { corpo } of enviados) {
      for (const campo of Object.keys(corpo as object)) expect(aceitos, campo).toContain(campo);
    }
  });

  it("a resposta da fatura traz todos os campos que o front lê", () => {
    const campos = Object.keys(esquemas["FaturaOut"]!.properties);
    for (const lido of [
      "cartao_id",
      "ano",
      "mes",
      "valor_em_aberto",
      "total_comprometido",
      "total_pago_no_mes",
      "situacao",
      "pagamentos",
      "dia_vencimento",
    ]) {
      expect(campos, lido).toContain(lido);
    }
    expect(campos).not.toContain("lancamento_id");
  });
});

describe("resumo com estorno (ADR-21)", () => {
  const mes = (extra: Record<string, unknown> = {}) => ({
    mes: 11,
    nome_mes: "Novembro",
    entradas: "1000.00",
    saidas: "70.00",
    estornos: "30.00",
    guardado_no_mes: "0.00",
    saldo: "930.00",
    saldo_inicial: "0.00",
    guardado_acumulado: "0.00",
    rendimentos: "0.00",
    perdas: "0.00",
    transferido: "0.00",
    por_conta: [],
    por_cartao: [],
    gastos_por_categoria: [{ categoria: "Vestuário", total: "-20.00", percentual: 0 }],
    ...extra,
  });

  it("lê `estornos` do mês e `total_estornos` do ano; as saídas já vêm líquidas", async () => {
    responder({
      ano: 2026,
      arquivado: false,
      total_guardado: "0.00",
      saldo_final: "930.00",
      total_entradas: "1000.00",
      total_saidas: "70.00",
      total_estornos: "30.00",
      por_conta: [],
      por_cartao: [],
      meses: [mes()],
    });

    const resumo = await api.resumo(2026);

    expect(resumo.totalEstornos).toBe(30);
    expect(resumo.totalSaidas).toBe(70);
    expect(resumo.meses[0]).toMatchObject({ saidas: 70, estornos: 30 });
  });

  it("categoria com mais estorno que gasto continua NEGATIVA (não vira zero)", async () => {
    responder({
      ano: 2026,
      arquivado: false,
      total_guardado: "0.00",
      saldo_final: "0.00",
      total_entradas: "0.00",
      total_saidas: "0.00",
      total_estornos: "0.00",
      por_conta: [],
      por_cartao: [],
      meses: [mes()],
    });

    const resumo = await api.resumo(2026);
    expect(resumo.meses[0]!.gastosPorCategoria[0]).toMatchObject({
      categoria: "Vestuário",
      total: -20,
    });
  });
});

describe("lançamento do tipo estorno", () => {
  it("é lido como estorno, com a categoria e sem forma de pagamento", async () => {
    responder([
      lancamentoOut({
        id: 5,
        tipo: "estorno",
        categoria_id: 7,
        conta_destino_id: null,
        conta_id: 4,
      }),
    ]);

    const [estorno] = await api.listarLancamentos(2026);

    expect(estorno).toMatchObject({ tipo: "estorno", categoriaId: "7", contaId: "4" });
    expect(estorno).not.toHaveProperty("formaPagamento");
  });

  it("ao criar, manda tipo estorno com a categoria e sem forma de pagamento", async () => {
    const enviados = responder(lancamentoOut({ tipo: "estorno", categoria_id: 7 }));
    await api.criarLancamento(2026, {
      data: "2026-12-22",
      descricao: "Devolução da blusa",
      valor: 100,
      tipo: "estorno",
      contaId: "3",
      categoriaId: "7",
    });

    expect(enviados[0]!.corpo).toEqual({
      data: "2026-12-22",
      valor: "100",
      tipo: "estorno",
      conta_id: 3,
      categoria_id: 7,
      descricao: "Devolução da blusa",
    });
  });
});

describe("importação com estorno", () => {
  it("lê tipo_sugerido 'estorno' da fatura do cartão, sem forma de pagamento", async () => {
    responder({
      total_lidas: 1,
      ja_importadas: 0,
      transacoes: [
        {
          fitid: "x1",
          data: "2026-11-10",
          valor: "45.00",
          descricao: "Estorno compra",
          tipo_sugerido: "estorno",
          forma_pagamento_sugerida: null,
          categoria_sugerida_id: null,
          categoria_sugerida_nome: null,
          duplicado: false,
          possivel_repetido: false,
          fora_do_ano: false,
        },
      ],
    });

    const previa = await api.previaImportacao(2026, new File(["x"], "f.pdf"), "pdf");
    expect(previa.transacoes[0]).toMatchObject({
      tipoSugerido: "estorno",
      formaPagamentoSugerida: null,
    });
  });
});
