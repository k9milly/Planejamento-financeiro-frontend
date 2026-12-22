/**
 * Regras da tela de conferência da importação (ADR-08, ADR-21): o que a pessoa
 * pode ajustar em cada linha da prévia e o que vai na confirmação.
 *
 * Fica fora da tela para ser testado sem desenhar nada.
 */
import type { TipoImportavel, TransacaoParaConfirmar, TransacaoPrevia } from "@/lib/api-client";

/** Os tipos que a prévia oferece. A prévia só sugere entrada/saída/estorno; a pessoa troca. */
export const TIPOS_DA_PREVIA: TipoImportavel[] = ["entrada", "saida", "estorno"];

/** Estado de uma linha da prévia: o que a API sugeriu, mais o que a pessoa pode ajustar. */
export type LinhaConferencia = TransacaoPrevia & {
  marcada: boolean;
  /** O tipo que vai na confirmação — começa igual ao sugerido, e a pessoa pode trocar. */
  tipo: TipoImportavel;
  categoriaId: string;
  lembrarCategoria: boolean;
};

export function paraLinha(t: TransacaoPrevia): LinhaConferencia {
  return {
    ...t,
    // "possível repetido" é opt-in pra não duplicar por engano; o resto do
    // lote vem marcado, já que importar o extrato inteiro é o caso comum.
    // "fora do ano" nunca pode ir — uma linha assim derruba a confirmação
    // inteira (ver `especificacao-tecnica-funcional.md`, seção 13).
    marcada: !t.possivelRepetido && !t.foraDoAno,
    tipo: t.tipoSugerido,
    categoriaId: t.categoriaSugeridaId ?? "",
    lembrarCategoria: false,
  };
}

/** Só saída e estorno têm categoria: é dela que o gasto sai ou é abatido. */
export const temCategoria = (tipo: TipoImportavel) => tipo === "saida" || tipo === "estorno";

/**
 * A linha como vai na confirmação.
 *
 * - **Forma de pagamento só vai em saída.** A fatura do cartão sugere "credito",
 *   mas se a pessoa trocar a linha para estorno ou entrada o backend recusaria a
 *   confirmação inteira (422): forma de pagamento só existe em saída.
 * - **Categoria** vai em saída e estorno; entrada não tem.
 * - **"Lembrar categoria"** só vale para saída: a regra aprendida sugere categoria
 *   de gasto, e uma descrição de estorno ("ESTORNO COMPRA X") não é um gasto novo.
 */
export function paraTransacaoConfirmar(
  l: LinhaConferencia,
  contaId: string,
): TransacaoParaConfirmar {
  return {
    fitid: l.fitid,
    data: l.data,
    valor: l.valor,
    tipo: l.tipo,
    contaId,
    ...(temCategoria(l.tipo) && l.categoriaId ? { categoriaId: l.categoriaId } : {}),
    ...(l.tipo === "saida" && l.formaPagamentoSugerida
      ? { formaPagamento: l.formaPagamentoSugerida }
      : {}),
    ...(l.tipo === "saida" && l.lembrarCategoria && l.categoriaId
      ? { aprenderPadrao: l.descricao }
      : {}),
    descricao: l.descricao,
  };
}
