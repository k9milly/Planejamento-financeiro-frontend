import { CreditCard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFatura } from "@/hooks/useFatura";
import { formatBRL, MONTHS, type Conta } from "@/lib/finance-data";

/**
 * Card de um cartão no Dashboard: a fatura do mês escolhido.
 *
 * Cada cartão é um componente próprio porque cada um precisa do seu
 * `useFatura` (Rules of Hooks — não dá para chamar o hook dentro de um
 * `.map()`). Mesma regra de `CartaoLinha`: sem plano B com outro número. A
 * fatura vem de `GET …/fatura/{mes}`, nunca do resumo anual, que termina em
 * dezembro e soma as parcelas do ano inteiro (ADR-20, seção 24 da spec).
 */
export function CartaoFaturaCard({
  cartao,
  ano,
  mes,
}: {
  cartao: Conta;
  ano: number;
  /** Mês da fatura (1–12). */
  mes: number;
}) {
  const { data: fatura, isError, refetch } = useFatura(ano, cartao.id, mes);
  const nomeDoMes = (MONTHS[mes - 1] ?? "").toLowerCase();

  return (
    <div className="rounded-xl border border-border bg-surface-2 p-4">
      <div className="flex items-center gap-2">
        <span
          className="flex size-8 items-center justify-center rounded-lg"
          style={{ backgroundColor: `${cartao.cor}26`, color: cartao.cor }}
        >
          <CreditCard size={15} />
        </span>
        <p className="truncate text-sm font-medium">{cartao.nome}</p>
      </div>
      {fatura ? (
        <>
          <p className="mt-3 text-xl font-semibold tabular-nums text-expense">
            {formatBRL(fatura.valorEmAberto)}
          </p>
          <p className="text-xs text-muted-foreground">
            fatura de {nomeDoMes} • {fatura.situacao === "pago" ? "paga" : "pendente"} • vence dia{" "}
            {cartao.diaVencimentoFatura}
          </p>
          {/* Só aparece quando há parcela futura: senão repetiria o valor de cima. */}
          {fatura.totalComprometido > fatura.valorEmAberto && (
            <p className="mt-1 text-xs text-muted-foreground">
              Total comprometido:{" "}
              <span className="tabular-nums">{formatBRL(fatura.totalComprometido)}</span> (inclui
              parcelas futuras)
            </p>
          )}
        </>
      ) : isError ? (
        <>
          <p className="mt-3 text-sm text-muted-foreground">Não foi possível carregar a fatura.</p>
          <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => refetch()}>
            Tentar de novo
          </Button>
        </>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">Carregando fatura…</p>
      )}
    </div>
  );
}
