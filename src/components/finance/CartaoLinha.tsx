import { CreditCard, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PagamentosDaFatura } from "@/components/finance/PagamentosDaFatura";
import { useFatura } from "@/hooks/useFatura";
import { podePagarFatura, textoDaFatura } from "@/lib/fatura-texto";
import { MONTHS, type Conta } from "@/lib/finance-data";

/**
 * Uma linha de cartão em Configurações → Contas.
 *
 * Precisa da fatura do mês, então mora num componente próprio — chamar
 * `useFatura` dentro de um `.map()` no componente pai violaria as Rules of
 * Hooks (o número de hooks mudaria a cada conta).
 *
 * **Sem plano B com outro número** (ADR-20): enquanto a fatura não chega, a
 * linha diz que está carregando; se falhar, diz que falhou e oferece tentar de
 * novo. Nunca mostra o saldo do resumo (que é o de dezembro, com as parcelas
 * do ano todo somadas) nem `R$ 0,00` — "R$ 0,00 em aberto" seria uma
 * afirmação falsa.
 *
 * **Celular:** abaixo de `sm`, a linha quebra em duas — ícone, nome e
 * editar/excluir em cima; valor, situação e "Pagar fatura" embaixo. Tudo numa
 * linha só não cabia em 375px (mesma ideia da wishlist).
 */
export function CartaoLinha({
  cartao,
  ano,
  mes,
  contas,
  onEditar,
  onExcluir,
  onPagar,
}: {
  cartao: Conta;
  ano: number;
  /** Mês da fatura (1–12). */
  mes: number;
  /** Todas as contas — para dizer de qual conta saiu cada pagamento. */
  contas: Conta[];
  onEditar: () => void;
  onExcluir: () => void;
  onPagar: () => void;
}) {
  const { data: fatura, isError, refetch } = useFatura(ano, cartao.id, mes);
  const nomeDoMes = (MONTHS[mes - 1] ?? "").toLowerCase();
  const texto = fatura ? textoDaFatura(fatura, nomeDoMes, undefined) : null;

  return (
    <li className="py-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span
          className="flex size-9 shrink-0 items-center justify-center rounded-lg"
          style={{ backgroundColor: `${cartao.cor}26`, color: cartao.cor }}
        >
          <CreditCard size={16} />
        </span>
        <div className="min-w-0 flex-1 basis-32">
          <p className="truncate font-medium">{cartao.nome}</p>
          <p className="text-xs text-muted-foreground">
            Cartão de crédito • vence dia {cartao.diaVencimentoFatura}
          </p>
        </div>
        <div className="flex shrink-0 gap-1 sm:order-last">
          <Button variant="ghost" size="icon" aria-label="Editar conta" onClick={onEditar}>
            <Pencil size={16} />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Excluir conta" onClick={onExcluir}>
            <Trash2 size={16} className="text-expense" />
          </Button>
        </div>
        <div className="order-last flex w-full items-center justify-between gap-3 sm:order-none sm:w-auto sm:justify-end">
          <div className="sm:text-right">
            {fatura && texto ? (
              <>
                <p className="tabular-nums text-expense">{texto.valor}</p>
                <p className="text-xs text-muted-foreground">
                  <span className={texto.tom === "ok" ? "text-income" : "text-muted-foreground"}>
                    {texto.detalhe}
                  </span>
                </p>
              </>
            ) : isError ? (
              <>
                <p className="text-xs text-muted-foreground">Não foi possível carregar a fatura.</p>
                <Button
                  variant="link"
                  size="sm"
                  className="h-auto p-0 text-xs"
                  onClick={() => refetch()}
                >
                  Tentar de novo
                </Button>
              </>
            ) : (
              <p className="text-xs text-muted-foreground">Carregando fatura…</p>
            )}
          </div>
          {podePagarFatura(fatura) && (
            <Button size="sm" variant="secondary" className="shrink-0" onClick={onPagar}>
              Pagar fatura
            </Button>
          )}
        </div>
      </div>
      {fatura && <PagamentosDaFatura pagamentos={fatura.pagamentos} contas={contas} ano={ano} />}
    </li>
  );
}
