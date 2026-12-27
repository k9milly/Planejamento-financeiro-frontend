import { useState } from "react";
import { CreditCard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PagamentosDaFatura } from "@/components/finance/PagamentosDaFatura";
import { PagarFaturaDialog } from "@/components/finance/PagarFaturaDialog";
import { useFatura } from "@/hooks/useFatura";
import { podePagarFatura, textoDaFatura } from "@/lib/fatura-texto";
import { formatBRL, MONTHS, type Conta } from "@/lib/finance-data";

/**
 * Card de um cartão no Dashboard: a fatura do mês escolhido.
 *
 * Cada cartão é um componente próprio porque cada um precisa do seu
 * `useFatura` (Rules of Hooks — não dá para chamar o hook dentro de um
 * `.map()`). Mesma regra de `CartaoLinha`: sem plano B com outro número. A
 * fatura vem de `GET …/fatura/{mes}`, nunca do resumo anual, que termina em
 * dezembro e soma as parcelas do ano inteiro (ADR-20, seção 24 da spec).
 *
 * **"Pagar fatura" mora aqui** (ADR-22): era o primeiro lugar onde se procurava
 * o botão, e ele só existia em Configurações. Aparece sempre que há valor em
 * aberto — inclusive depois de um pagamento parcial ou de uma compra nova.
 */
export function CartaoFaturaCard({
  cartao,
  ano,
  mes,
  contas,
}: {
  cartao: Conta;
  ano: number;
  /** Mês da fatura (1–12). */
  mes: number;
  /** Todas as contas: as correntes são de onde o pagamento pode sair. */
  contas: Conta[];
}) {
  const { data: fatura, isError, refetch } = useFatura(ano, cartao.id, mes);
  const [pagando, setPagando] = useState(false);
  const nomeDoMes = (MONTHS[mes - 1] ?? "").toLowerCase();
  const texto = fatura ? textoDaFatura(fatura, nomeDoMes, fatura.diaVencimento ?? undefined) : null;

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
      {fatura && texto ? (
        <>
          <p className="mt-3 text-xl font-semibold tabular-nums text-expense">{texto.valor}</p>
          <p className="text-xs text-muted-foreground">{texto.detalhe}</p>
          {/* Só aparece quando há parcela futura: senão repetiria o valor de cima. */}
          {fatura.totalComprometido > fatura.valorEmAberto && (
            <p className="mt-1 text-xs text-muted-foreground">
              Total comprometido:{" "}
              <span className="tabular-nums">{formatBRL(fatura.totalComprometido)}</span> (inclui
              parcelas futuras)
            </p>
          )}
          {podePagarFatura(fatura) && (
            <Button
              size="sm"
              variant="secondary"
              className="mt-3 w-full"
              onClick={() => setPagando(true)}
            >
              Pagar fatura
            </Button>
          )}
          <PagamentosDaFatura pagamentos={fatura.pagamentos} contas={contas} ano={ano} />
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

      {pagando && (
        <PagarFaturaDialog
          cartao={cartao}
          ano={ano}
          mes={mes}
          contasCorrentes={contas.filter((c) => c.tipo === "corrente")}
          onFechar={() => setPagando(false)}
        />
      )}
    </div>
  );
}
