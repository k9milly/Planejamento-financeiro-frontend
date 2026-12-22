/**
 * Regras dos filtros da lista de Lançamentos (seção 23 da spec).
 *
 * Tudo aqui é função pura, sem React, para ser testada de ponta a ponta sem
 * montar a tela. A tela guarda o que a pessoa escolheu em `FiltrosDaTela` (com
 * os valores digitados como texto); `paraFiltrosDaApi` traduz isso para o que
 * o servidor entende.
 */
import type { FiltrosDeLancamentosApi } from "@/lib/api-client";
import type { FormaPagamentoFiltro, Lancamento, TipoLancamento } from "@/lib/finance-data";

/** O que está escolhido nos seletores. "todas"/"todos" = sem filtro. */
export interface FiltrosDaTela {
  categoriaId: string;
  tipo: "todos" | TipoLancamento;
  formaPagamento: "todas" | FormaPagamentoFiltro;
  contaId: string;
  soParceladas: boolean;
  /** Texto digitado (ex.: "1.234,56"); vazio = sem limite. */
  valorMin: string;
  valorMax: string;
}

export const FILTROS_VAZIOS: FiltrosDaTela = {
  categoriaId: "todas",
  tipo: "todos",
  formaPagamento: "todas",
  contaId: "todas",
  soParceladas: false,
  valorMin: "",
  valorMax: "",
};

/**
 * Só saída tem forma de pagamento (ADR-0001). Escolher uma forma fixa o tipo em
 * "Saída": sem isso, a pessoa montaria uma combinação (ex.: Entrada + Pix) que
 * o servidor recusa (422) e que nunca teria resultado. O tipo que ela tinha
 * escolhido antes fica guardado em `filtros.tipo` e volta quando ela desfaz a
 * forma — por isso o tipo "de verdade" é calculado aqui, não gravado.
 */
export function tipoEfetivo(filtros: FiltrosDaTela): "todos" | TipoLancamento {
  return filtros.formaPagamento !== "todas" ? "saida" : filtros.tipo;
}

/** O tipo está fixado pela forma de pagamento (e o seletor de tipo fica travado)? */
export const tipoTravado = (filtros: FiltrosDaTela): boolean => filtros.formaPagamento !== "todas";

/**
 * Lê um valor digitado em reais. Aceita "12", "12,5", "12.5" e "1.234,56".
 * Vazio = sem limite (`undefined`); lixo ou negativo = `"invalido"`.
 */
export function lerValor(texto: string): number | undefined | "invalido" {
  const limpo = texto.trim().replace(/\s/g, "");
  if (limpo === "") return undefined;
  // Com vírgula, o ponto é separador de milhar ("1.234,56"); sem vírgula, é decimal.
  const normalizado = limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo;
  if (!/^\d+(\.\d+)?$/.test(normalizado)) return "invalido";
  const numero = Number(normalizado);
  return Number.isFinite(numero) ? numero : "invalido";
}

export interface IntervaloDeValor {
  min?: number;
  max?: number;
  /**
   * `"invalido"`: algum campo não é um número. `"minimo-maior"`: mínimo maior
   * que o máximo — o servidor responderia 422, então a tela avisa e nem consulta.
   */
  erro?: "invalido" | "minimo-maior";
}

export function intervaloDeValor(filtros: FiltrosDaTela): IntervaloDeValor {
  const min = lerValor(filtros.valorMin);
  const max = lerValor(filtros.valorMax);
  if (min === "invalido" || max === "invalido") return { erro: "invalido" };
  if (min !== undefined && max !== undefined && min > max) return { erro: "minimo-maior" };
  return {
    ...(min !== undefined ? { min } : {}),
    ...(max !== undefined ? { max } : {}),
  };
}

/**
 * Quantos filtros estão ligados (o "2" de "Filtros · 2" no celular).
 * "Valor" conta uma vez, tenha mínimo, máximo ou os dois. O tipo só conta
 * quando a pessoa escolheu: o "Saída" que vem de uma forma de pagamento já
 * está dentro da contagem da forma.
 */
export function contarFiltrosAtivos(filtros: FiltrosDaTela): number {
  return [
    filtros.categoriaId !== "todas",
    filtros.formaPagamento === "todas" && filtros.tipo !== "todos",
    filtros.formaPagamento !== "todas",
    filtros.contaId !== "todas",
    filtros.soParceladas,
    filtros.valorMin.trim() !== "" || filtros.valorMax.trim() !== "",
  ].filter(Boolean).length;
}

/** Traduz a escolha na tela para os parâmetros da API (só os que estão ligados). */
export function paraFiltrosDaApi(filtros: FiltrosDaTela, mes: number): FiltrosDeLancamentosApi {
  const tipo = tipoEfetivo(filtros);
  const { min, max, erro } = intervaloDeValor(filtros);
  return {
    ...(mes !== 0 ? { mes } : {}),
    ...(filtros.categoriaId !== "todas" ? { categoriaId: filtros.categoriaId } : {}),
    ...(tipo !== "todos" ? { tipo } : {}),
    ...(filtros.formaPagamento !== "todas" ? { formaPagamento: filtros.formaPagamento } : {}),
    ...(filtros.contaId !== "todas" ? { contaId: filtros.contaId } : {}),
    ...(filtros.soParceladas ? { parcelado: true } : {}),
    // Com valor inválido a tela não consulta (ver `erro`); não manda meio filtro.
    ...(!erro && min !== undefined ? { valorMin: min } : {}),
    ...(!erro && max !== undefined ? { valorMax: max } : {}),
  };
}

export interface ResumoDaSelecao {
  quantidade: number;
  saidas: number;
  entradas: number;
  /** Estorno abate gasto (ADR-21): aparece à parte, não entra em entradas nem em saídas. */
  estornos: number;
}

/** Totais da seleção atual (o que está na tela), não do mês inteiro. */
export function resumirSelecao(lancamentos: Lancamento[]): ResumoDaSelecao {
  let saidas = 0;
  let entradas = 0;
  let estornos = 0;
  for (const l of lancamentos) {
    if (l.tipo === "saida") saidas += l.valor;
    else if (l.tipo === "entrada") entradas += l.valor;
    else if (l.tipo === "estorno") estornos += l.valor;
  }
  return { quantidade: lancamentos.length, saidas, entradas, estornos };
}
