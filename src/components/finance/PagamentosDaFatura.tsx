import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmarExclusao } from "@/components/finance/ConfirmarExclusao";
import { useExcluirLancamento } from "@/hooks/useLancamentos";
import { descreverPagamento } from "@/lib/fatura-texto";
import { formatBRL, type Conta, type Lancamento } from "@/lib/finance-data";
import { toast } from "@/lib/toast";

/**
 * Pagamentos do mês, embaixo do card ou da linha do cartão (seção 28):
 * "10/12 · R$ 100,00 · Nubank", "15/12 · R$ 50,00 · pago por Ana".
 *
 * **Desfazer** pede confirmação e é apagar o lançamento do pagamento
 * (`DELETE /anos/{ano}/lancamentos/{id}`): a situação da fatura se recalcula
 * sozinha. A rota antiga `…/desfazer` responde 410 desde o ADR-22.
 */
export function PagamentosDaFatura({
  pagamentos,
  contas,
  ano,
}: {
  pagamentos: Lancamento[];
  contas: Conta[];
  ano: number;
}) {
  const excluir = useExcluirLancamento(ano);
  const [desfazendo, setDesfazendo] = useState<Lancamento | null>(null);

  if (pagamentos.length === 0) return null;

  function confirmar() {
    if (!desfazendo) return;
    excluir
      .mutateAsync(desfazendo.id)
      .then(() => {
        toast.success("Pagamento desfeito.");
        setDesfazendo(null);
      })
      // Não fecha no erro: a mensagem do servidor precisa continuar visível.
      .catch((e) =>
        toast.error(e instanceof Error ? e.message : "Não foi possível desfazer o pagamento."),
      );
  }

  return (
    <>
      <ul className="mt-2 space-y-1" aria-label="Pagamentos do mês">
        {pagamentos.map((p) => (
          <li key={p.id} className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="min-w-0 flex-1 truncate">{descreverPagamento(p, contas)}</span>
            <Button
              variant="link"
              size="sm"
              className="h-auto p-0 text-xs"
              onClick={() => setDesfazendo(p)}
            >
              Desfazer
            </Button>
          </li>
        ))}
      </ul>

      <ConfirmarExclusao
        aberto={desfazendo !== null}
        aoFechar={() => setDesfazendo(null)}
        titulo="Desfazer pagamento?"
        confirmando={excluir.isPending}
        aoConfirmar={confirmar}
        rotuloConfirmar="Desfazer"
        rotuloPendente="Desfazendo…"
      >
        {desfazendo && (
          <>
            <p>
              Pagamento de <strong>{formatBRL(desfazendo.valor)}</strong>:{" "}
              {descreverPagamento(desfazendo, contas)}.
            </p>
            <p>A fatura volta a mostrar esse valor em aberto.</p>
          </>
        )}
      </ConfirmarExclusao>
    </>
  );
}
