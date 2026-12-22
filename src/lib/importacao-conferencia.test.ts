/**
 * Conferência da importação com estorno (ADR-21, seção 27): o que a pessoa pode
 * trocar na prévia e o que vai na confirmação.
 */
import { describe, expect, it } from "vitest";
import type { TransacaoPrevia } from "@/lib/api-client";
import {
  paraLinha,
  paraTransacaoConfirmar,
  temCategoria,
  TIPOS_DA_PREVIA,
  type LinhaConferencia,
} from "@/lib/importacao-conferencia";

const previa = (extra: Partial<TransacaoPrevia> = {}): TransacaoPrevia => ({
  fitid: "x1",
  data: "2026-11-10",
  valor: 45,
  descricao: "Loja X",
  tipoSugerido: "saida",
  formaPagamentoSugerida: null,
  categoriaSugeridaId: null,
  categoriaSugeridaNome: null,
  duplicado: false,
  possivelRepetido: false,
  foraDoAno: false,
  ...extra,
});

const linha = (extra: Partial<LinhaConferencia> = {}): LinhaConferencia => ({
  ...paraLinha(previa()),
  ...extra,
});

describe("opções de tipo da prévia", () => {
  it("Entrada, Saída e Estorno", () => {
    expect(TIPOS_DA_PREVIA).toEqual(["entrada", "saida", "estorno"]);
  });

  it("só saída e estorno têm categoria", () => {
    expect(temCategoria("saida")).toBe(true);
    expect(temCategoria("estorno")).toBe(true);
    expect(temCategoria("entrada")).toBe(false);
  });
});

describe("paraLinha", () => {
  it("o tipo escolhido começa igual ao sugerido (estorno da fatura chega como estorno)", () => {
    expect(paraLinha(previa({ tipoSugerido: "estorno" })).tipo).toBe("estorno");
    expect(paraLinha(previa({ tipoSugerido: "entrada" })).tipo).toBe("entrada");
  });

  it("repetida e fora do ano continuam desmarcadas", () => {
    expect(paraLinha(previa({ possivelRepetido: true })).marcada).toBe(false);
    expect(paraLinha(previa({ foraDoAno: true })).marcada).toBe(false);
    expect(paraLinha(previa()).marcada).toBe(true);
  });
});

describe("paraTransacaoConfirmar", () => {
  it("saída da fatura do cartão leva a forma de pagamento, a categoria e a regra aprendida", () => {
    const enviado = paraTransacaoConfirmar(
      linha({
        formaPagamentoSugerida: "credito",
        categoriaId: "8",
        lembrarCategoria: true,
      }),
      "4",
    );
    expect(enviado).toEqual({
      fitid: "x1",
      data: "2026-11-10",
      valor: 45,
      tipo: "saida",
      contaId: "4",
      categoriaId: "8",
      formaPagamento: "credito",
      aprenderPadrao: "Loja X",
      descricao: "Loja X",
    });
  });

  it("estorno leva a categoria, e NÃO leva forma de pagamento nem regra aprendida", () => {
    // Se a prévia trouxe "credito" e a pessoa trocou a linha para estorno, o
    // backend recusaria a confirmação inteira (422).
    const enviado = paraTransacaoConfirmar(
      linha({
        tipo: "estorno",
        formaPagamentoSugerida: "credito",
        categoriaId: "7",
        lembrarCategoria: true,
      }),
      "4",
    );
    expect(enviado).toMatchObject({ tipo: "estorno", contaId: "4", categoriaId: "7" });
    expect(enviado).not.toHaveProperty("formaPagamento");
    expect(enviado).not.toHaveProperty("aprenderPadrao");
  });

  it("estorno sem categoria escolhida vai sem categoria (a API aceita)", () => {
    expect(paraTransacaoConfirmar(linha({ tipo: "estorno" }), "3")).not.toHaveProperty(
      "categoriaId",
    );
  });

  it("entrada não leva categoria nem forma de pagamento", () => {
    const enviado = paraTransacaoConfirmar(
      linha({ tipo: "entrada", categoriaId: "8", formaPagamentoSugerida: "credito" }),
      "3",
    );
    expect(enviado).toMatchObject({ tipo: "entrada" });
    expect(enviado).not.toHaveProperty("categoriaId");
    expect(enviado).not.toHaveProperty("formaPagamento");
  });

  it("trocar a linha de entrada para estorno (extrato de conta) é o caminho da spec", () => {
    const doExtrato = paraLinha(previa({ tipoSugerido: "entrada" }));
    expect(
      paraTransacaoConfirmar({ ...doExtrato, tipo: "estorno", categoriaId: "7" }, "3"),
    ).toMatchObject({
      tipo: "estorno",
      categoriaId: "7",
    });
  });
});
