/**
 * Regras dos filtros de Lançamentos (seção 23 da spec), sem tela.
 */
import { describe, expect, it } from "vitest";
import {
  contarFiltrosAtivos,
  FILTROS_VAZIOS,
  intervaloDeValor,
  lerValor,
  paraFiltrosDaApi,
  resumirSelecao,
  tipoEfetivo,
  tipoTravado,
  type FiltrosDaTela,
} from "@/lib/filtros-lancamentos";
import type { Lancamento } from "@/lib/finance-data";

const com = (parcial: Partial<FiltrosDaTela>): FiltrosDaTela => ({ ...FILTROS_VAZIOS, ...parcial });

describe("lerValor", () => {
  it.each([
    ["12", 12],
    ["12,5", 12.5],
    ["12.5", 12.5],
    ["1.234,56", 1234.56],
    ["  340  ", 340],
    ["0", 0],
  ])("lê %j como %j", (texto, esperado) => {
    expect(lerValor(texto)).toBe(esperado);
  });

  it("vazio significa sem limite", () => {
    expect(lerValor("")).toBeUndefined();
    expect(lerValor("   ")).toBeUndefined();
  });

  it.each(["abc", "12a", "-5", "1,2,3", "R$ 10", "--"])("recusa %j", (texto) => {
    expect(lerValor(texto)).toBe("invalido");
  });
});

describe("intervaloDeValor", () => {
  it("sem nada digitado, sem limites e sem erro", () => {
    expect(intervaloDeValor(FILTROS_VAZIOS)).toEqual({});
  });

  it("só mínimo, só máximo, ou os dois", () => {
    expect(intervaloDeValor(com({ valorMin: "10" }))).toEqual({ min: 10 });
    expect(intervaloDeValor(com({ valorMax: "50,5" }))).toEqual({ max: 50.5 });
    expect(intervaloDeValor(com({ valorMin: "10", valorMax: "50" }))).toEqual({ min: 10, max: 50 });
  });

  it("mínimo igual ao máximo vale (os dois são inclusivos)", () => {
    expect(intervaloDeValor(com({ valorMin: "30", valorMax: "30" }))).toEqual({ min: 30, max: 30 });
  });

  it("mínimo maior que o máximo é erro, e a tela avisa em vez de consultar", () => {
    expect(intervaloDeValor(com({ valorMin: "100", valorMax: "50" })).erro).toBe("minimo-maior");
  });

  it("texto que não é número é erro", () => {
    expect(intervaloDeValor(com({ valorMin: "abc" })).erro).toBe("invalido");
  });
});

describe("tipo fixado pela forma de pagamento", () => {
  it("sem forma, vale o tipo escolhido", () => {
    expect(tipoEfetivo(com({ tipo: "entrada" }))).toBe("entrada");
    expect(tipoTravado(com({ tipo: "entrada" }))).toBe(false);
  });

  it("com forma (qualquer uma, até 'não informado'), o tipo vira Saída e trava", () => {
    for (const forma of ["pix", "credito", "debito", "dinheiro", "nao_informado"] as const) {
      const f = com({ formaPagamento: forma, tipo: "entrada" });
      expect(tipoEfetivo(f)).toBe("saida");
      expect(tipoTravado(f)).toBe(true);
    }
  });

  it("o tipo escolhido antes volta quando a forma é desfeita", () => {
    const antes = com({ tipo: "entrada" });
    const comForma = { ...antes, formaPagamento: "pix" as const };
    const depois = { ...comForma, formaPagamento: "todas" as const };
    expect(tipoEfetivo(comForma)).toBe("saida");
    expect(tipoEfetivo(depois)).toBe("entrada");
  });
});

describe("paraFiltrosDaApi", () => {
  it("sem nada escolhido, não manda filtro nenhum", () => {
    expect(paraFiltrosDaApi(FILTROS_VAZIOS, 0)).toEqual({});
  });

  it("'Ano inteiro' (mês 0) não manda mês; um mês manda", () => {
    expect(paraFiltrosDaApi(FILTROS_VAZIOS, 0)).not.toHaveProperty("mes");
    expect(paraFiltrosDaApi(FILTROS_VAZIOS, 11)).toEqual({ mes: 11 });
  });

  it("manda todos os filtros novos, com 'não informado' separado de débito", () => {
    const filtros = com({
      categoriaId: "3",
      formaPagamento: "nao_informado",
      contaId: "7",
      soParceladas: true,
      valorMin: "10,50",
      valorMax: "99",
    });
    expect(paraFiltrosDaApi(filtros, 11)).toEqual({
      mes: 11,
      categoriaId: "3",
      tipo: "saida",
      formaPagamento: "nao_informado",
      contaId: "7",
      parcelado: true,
      valorMin: 10.5,
      valorMax: 99,
    });
  });

  it("'só parceladas' desligado não manda parcelado=false", () => {
    expect(paraFiltrosDaApi(com({ soParceladas: false }), 0)).not.toHaveProperty("parcelado");
  });

  it("com forma de pagamento, manda tipo=saida mesmo que outro tipo estivesse escolhido", () => {
    const filtros = com({ tipo: "entrada", formaPagamento: "pix" });
    expect(paraFiltrosDaApi(filtros, 0)).toEqual({ tipo: "saida", formaPagamento: "pix" });
  });

  it("valor inválido não manda meio filtro de valor", () => {
    const filtros = com({ valorMin: "100", valorMax: "50" });
    const api = paraFiltrosDaApi(filtros, 0);
    expect(api).not.toHaveProperty("valorMin");
    expect(api).not.toHaveProperty("valorMax");
  });

  it("mínimo zero é um filtro de verdade (não é 'sem limite')", () => {
    expect(paraFiltrosDaApi(com({ valorMin: "0" }), 0)).toEqual({ valorMin: 0 });
  });
});

describe("contarFiltrosAtivos (o 'N' de 'Filtros · N')", () => {
  it("sem nada, zero", () => {
    expect(contarFiltrosAtivos(FILTROS_VAZIOS)).toBe(0);
  });

  it("conta cada filtro ligado", () => {
    expect(contarFiltrosAtivos(com({ categoriaId: "3" }))).toBe(1);
    expect(contarFiltrosAtivos(com({ tipo: "entrada" }))).toBe(1);
    expect(contarFiltrosAtivos(com({ contaId: "7" }))).toBe(1);
    expect(contarFiltrosAtivos(com({ soParceladas: true }))).toBe(1);
    expect(contarFiltrosAtivos(com({ categoriaId: "3", contaId: "7", soParceladas: true }))).toBe(
      3,
    );
  });

  it("valor conta uma vez, tenha mínimo, máximo ou os dois", () => {
    expect(contarFiltrosAtivos(com({ valorMin: "10" }))).toBe(1);
    expect(contarFiltrosAtivos(com({ valorMax: "10" }))).toBe(1);
    expect(contarFiltrosAtivos(com({ valorMin: "10", valorMax: "20" }))).toBe(1);
  });

  it("a forma de pagamento conta uma vez só: o 'Saída' que ela impõe não conta de novo", () => {
    expect(contarFiltrosAtivos(com({ formaPagamento: "pix" }))).toBe(1);
    expect(contarFiltrosAtivos(com({ formaPagamento: "pix", tipo: "entrada" }))).toBe(1);
  });
});

describe("resumirSelecao", () => {
  const l = (tipo: Lancamento["tipo"], valor: number): Lancamento => ({
    id: `${tipo}-${valor}`,
    data: "2026-11-10",
    descricao: "x",
    valor,
    tipo,
    contaId: "1",
  });

  it("conta tudo, e soma só saídas e entradas", () => {
    const resumo = resumirSelecao([
      l("saida", 100),
      l("saida", 240),
      l("entrada", 1000),
      l("transferencia", 500),
      l("guardado", 50),
    ]);
    expect(resumo).toEqual({ quantidade: 5, saidas: 340, entradas: 1000, estornos: 0 });
  });

  it("estorno aparece à parte: não é entrada e não some dentro das saídas", () => {
    const resumo = resumirSelecao([l("saida", 100), l("estorno", 30), l("estorno", 20)]);
    expect(resumo).toEqual({ quantidade: 3, saidas: 100, entradas: 0, estornos: 50 });
  });

  it("seleção vazia", () => {
    expect(resumirSelecao([])).toEqual({ quantidade: 0, saidas: 0, entradas: 0, estornos: 0 });
  });
});
