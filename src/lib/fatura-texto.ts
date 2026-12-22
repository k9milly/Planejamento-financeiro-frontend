/**
 * Textos e regras da fatura do cartão na tela (spec, seção 28, ADR-22).
 *
 * Fica fora dos componentes porque o Dashboard e Configurações → Contas mostram
 * a mesma fatura e têm que dizer exatamente a mesma coisa.
 */
import type { Fatura } from "@/lib/api-client";
import { formatBRL, formatDate, type Conta, type Lancamento } from "@/lib/finance-data";

/**
 * O botão "Pagar fatura" aparece **sempre que há valor em aberto**: depois de um
 * pagamento parcial, ou de uma compra feita depois de pagar. Era a causa do
 * defeito original — a situação "paga" era gravada uma vez e o botão sumia para
 * sempre, mesmo com dinheiro em aberto.
 */
export const podePagarFatura = (fatura: Fatura | undefined): boolean =>
  !!fatura && fatura.valorEmAberto > 0;

export interface TextoDaFatura {
  /** O número grande do card. Nunca negativo: crédito vai no `detalhe`. */
  valor: string;
  /** A linha pequena embaixo. */
  detalhe: string;
  /** `ok` = nada a pagar (paga, ou sem valor); pinta o estado de verde. */
  tom: "ok" | "pendente";
}

/**
 * O que cada situação mostra (tabela da seção 28):
 *
 * | situação    | texto                                          |
 * | ----------- | ---------------------------------------------- |
 * | `pendente`  | "R$ 300,00 · pendente · vence dia 10"          |
 * | `parcial`   | "R$ 100,00 pagos · faltam R$ 200,00"           |
 * | `paga`      | "paga" (e "crédito de R$ X" se negativo)       |
 * | `sem_valor` | "nada a pagar" (ou "crédito de R$ X")          |
 */
export function textoDaFatura(
  fatura: Fatura,
  nomeDoMes: string,
  diaVencimento: number | undefined,
): TextoDaFatura {
  const credito = fatura.valorEmAberto < 0 ? formatBRL(-fatura.valorEmAberto) : null;
  const valor = formatBRL(Math.max(0, fatura.valorEmAberto));
  const doMes = `fatura de ${nomeDoMes}`;
  const vence = diaVencimento ? ` • vence dia ${diaVencimento}` : "";

  switch (fatura.situacao) {
    case "pendente":
      return { valor, detalhe: `${doMes} • pendente${vence}`, tom: "pendente" };
    case "parcial":
      return {
        valor,
        detalhe: `${doMes} • ${formatBRL(fatura.totalPagoNoMes)} pagos · faltam ${valor}${vence}`,
        tom: "pendente",
      };
    case "paga":
      return {
        valor,
        detalhe: `${doMes} • paga${credito ? ` • crédito de ${credito}` : ""}`,
        tom: "ok",
      };
    case "sem_valor":
      return {
        valor,
        detalhe: `${doMes} • ${credito ? `crédito de ${credito}` : "nada a pagar"}`,
        tom: "ok",
      };
  }
}

/**
 * Uma linha da lista de pagamentos do mês: "10/12 · R$ 100,00 · Nubank" ou
 * "15/12 · R$ 50,00 · pago por Ana".
 *
 * Quem pagou depende do lançamento (ADR-22): **transferência** = saiu de uma
 * conta sua (`contaId` é a corrente); **entrada** no cartão = outra pessoa, e o
 * nome, se foi dado, vem entre parênteses no fim da descrição.
 */
export function descreverPagamento(pagamento: Lancamento, contas: Conta[]): string {
  const data = formatDate(pagamento.data).slice(0, 5);
  const partes = [data, formatBRL(pagamento.valor)];
  if (pagamento.tipo === "entrada") {
    const nome = /\(pago por (.+)\)\s*$/.exec(pagamento.descricao)?.[1];
    partes.push(nome ? `pago por ${nome}` : "pago por outra pessoa");
  } else {
    partes.push(contas.find((c) => c.id === pagamento.contaId)?.nome ?? "conta");
  }
  return partes.join(" · ");
}
