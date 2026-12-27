/**
 * O que o `api-client` manda e lê sobre os dias do cartão (ADR-23, 17a). O
 * `fetch` é trocado por um que anota o pedido; sem rede nenhuma.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api-client";
import openapi from "@/lib/contrato/openapi.json";

type Esquema = { properties: Record<string, unknown> };
const esquemas = openapi.components.schemas as unknown as Record<string, Esquema>;

function responder(corpo: unknown, status = 200) {
  const enviados: { metodo: string; caminho: string; corpo: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      enviados.push({
        metodo: init?.method ?? "GET",
        caminho: new URL(url).pathname,
        corpo: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      });
      return new Response(status === 204 ? null : JSON.stringify(corpo), {
        status,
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

const contaOut = {
  id: 4,
  nome: "Mercado Pago",
  cor: "#009ee3",
  ordem: 0,
  ativa: true,
  tipo: "cartao_credito",
  dia_vencimento_fatura: 2,
  dia_fechamento_fatura: 25,
  conta_pagamento_padrao_id: null,
};

describe("dias do cartão no fio", () => {
  it("lê o dia de fechamento, e `null` quando não há", async () => {
    responder([contaOut, { ...contaOut, id: 5, dia_fechamento_fatura: null }]);
    const contas = await api.listarContas();

    expect(contas[0]).toMatchObject({ diaVencimentoFatura: 2, diaFechamentoFatura: 25 });
    expect(contas[1]!.diaFechamentoFatura).toBeNull();
  });

  it("PATCH: nomes em snake_case, `null` vai explícito e ausente não vai", async () => {
    const enviados = responder(contaOut);
    await api.atualizarConta("4", { diaFechamentoFatura: null, vigenteDesde: "2027-03" });
    await api.atualizarConta("4", { nome: "MP" });

    expect(enviados[0]!.corpo).toEqual({
      dia_fechamento_fatura: null,
      vigente_desde: "2027-03",
    });
    expect(enviados[1]!.corpo).toEqual({ nome: "MP" });
    for (const campo of Object.keys(enviados[0]!.corpo as object)) {
      expect(Object.keys(esquemas["ContaAtualizar"]!.properties)).toContain(campo);
    }
  });

  it("POST: o fechamento vai quando informado", async () => {
    const enviados = responder(contaOut);
    await api.criarConta({
      nome: "MP",
      tipo: "cartao_credito",
      diaVencimentoFatura: 2,
      diaFechamentoFatura: 25,
    });
    expect(enviados[0]!.corpo).toMatchObject({ dia_fechamento_fatura: 25 });
  });

  it("histórico: lê as linhas, e a base continua sem id", async () => {
    responder([
      { id: null, vigente_desde: null, dia_vencimento: 10, dia_fechamento: null },
      { id: 12, vigente_desde: "2027-03", dia_vencimento: 2, dia_fechamento: 25 },
    ]);
    expect(await api.listarCiclosDeFatura("4")).toEqual([
      { id: null, vigenteDesde: null, diaVencimento: 10, diaFechamento: null },
      { id: "12", vigenteDesde: "2027-03", diaVencimento: 2, diaFechamento: 25 },
    ]);
  });

  it("desfazer é DELETE e aceita a resposta 204 sem corpo", async () => {
    const enviados = responder(null, 204);
    await expect(api.desfazerMudancaDeDia("4", "12")).resolves.toBeUndefined();
    expect(enviados[0]).toMatchObject({
      metodo: "DELETE",
      caminho: "/contas/4/ciclos-fatura/12",
    });
  });
});
