import { CreditCard, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFatura } from "@/hooks/useFatura";
import { formatBRL, MONTHS, type Conta } from "@/lib/finance-data";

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
 */
export function CartaoLinha({
  cartao,
  ano,
  mes,
  onEditar,
  onExcluir,
  onPagar,
}: {
  cartao: Conta;
  ano: number;
  /** Mês da fatura (1–12). */
  mes: number;
  onEditar: () => void;
  onExcluir: () => void;
  onPagar: () => void;
}) {
  const { data: fatura, isError, refetch } = useFatura(ano, cartao.id, mes);
  const paga = fatura?.situacao === "pago";
  const nomeDoMes = (MONTHS[mes - 1] ?? "").toLowerCase();

  return (
    <li className="flex items-center gap-3 py-3 text-sm">
      <span
        className="flex size-9 shrink-0 items-center justify-center rounded-lg"
        style={{ backgroundColor: `${cartao.cor}26`, color: cartao.cor }}
      >
        <CreditCard size={16} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{cartao.nome}</p>
        <p className="text-xs text-muted-foreground">
          Cartão de crédito • vence dia {cartao.diaVencimentoFatura}
        </p>
      </div>
      <div className="text-right">
        {fatura ? (
          <>
            <p className="tabular-nums text-expense">{formatBRL(fatura.valorEmAberto)}</p>
            <p className="text-xs text-muted-foreground">
              fatura de {nomeDoMes} •{" "}
              <span className={paga ? "text-income" : "text-muted-foreground"}>
                {paga ? "paga" : "pendente"}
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
      {fatura && !paga && (
        <Button size="sm" variant="secondary" onClick={onPagar}>
          Pagar fatura
        </Button>
      )}
      <div className="flex shrink-0 gap-1">
        <Button variant="ghost" size="icon" aria-label="Editar conta" onClick={onEditar}>
          <Pencil size={16} />
        </Button>
        <Button variant="ghost" size="icon" aria-label="Excluir conta" onClick={onExcluir}>
          <Trash2 size={16} className="text-expense" />
        </Button>
      </div>
    </li>
  );
}
