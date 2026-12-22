import { useState } from "react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useFatura, usePagarFatura } from "@/hooks/useFatura";
import { formatBRL, type Conta } from "@/lib/finance-data";

const selectCls =
  "h-9 rounded-lg border border-border bg-surface-2 px-3 text-sm outline-none focus:ring-2 focus:ring-ring";

/**
 * Diálogo "Pagar fatura".
 *
 * "Confirmar pagamento" só fica habilitado com a fatura **carregada** e valor
 * em aberto **maior que zero** (spec, seção 24). Antes, com a fatura sem
 * carregar, o valor caía para `R$ 0,00` e o botão continuava ativo: dava para
 * "pagar" um valor que a tela nem sabia qual era.
 */
export function PagarFaturaDialog({
  cartao,
  ano,
  mes,
  contasCorrentes,
  onFechar,
}: {
  cartao: Conta;
  ano: number;
  /** Mês da fatura (1–12). */
  mes: number;
  contasCorrentes: Conta[];
  onFechar: () => void;
}) {
  const { data: fatura, isError, refetch } = useFatura(ano, cartao.id, mes);
  const pagar = usePagarFatura(ano);
  const [contaPagamentoId, setContaPagamentoId] = useState(contasCorrentes[0]?.id ?? "");

  const podePagar = !!fatura && fatura.valorEmAberto > 0;

  function confirmar() {
    if (!podePagar) return;
    pagar
      .mutateAsync({
        cartaoId: cartao.id,
        mes,
        ...(contaPagamentoId ? { contaPagamentoId } : {}),
      })
      .then(() => {
        toast.success(`Fatura da ${cartao.nome} paga.`);
        onFechar();
      })
      .catch((e) =>
        toast.error(e instanceof Error ? e.message : "Não foi possível pagar a fatura."),
      );
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="bg-card">
        <DialogHeader>
          <DialogTitle>Pagar fatura — {cartao.nome}</DialogTitle>
        </DialogHeader>
        {fatura ? (
          fatura.valorEmAberto > 0 ? (
            <p className="text-sm text-muted-foreground">
              Valor em aberto:{" "}
              <span className="font-medium text-expense">{formatBRL(fatura.valorEmAberto)}</span>.
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">Nada em aberto neste mês.</p>
          )
        ) : isError ? (
          <p className="text-sm text-muted-foreground">
            Não foi possível carregar a fatura.{" "}
            <Button variant="link" size="sm" className="h-auto p-0" onClick={() => refetch()}>
              Tentar de novo
            </Button>
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">Carregando fatura…</p>
        )}
        <div className="grid gap-2">
          <Label htmlFor="conta-pagamento">De qual conta sai o pagamento?</Label>
          <select
            id="conta-pagamento"
            className={selectCls}
            value={contaPagamentoId}
            onChange={(e) => setContaPagamentoId(e.target.value)}
          >
            {contasCorrentes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onFechar}>
            Cancelar
          </Button>
          <Button onClick={confirmar} disabled={!podePagar || pagar.isPending}>
            Confirmar pagamento
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
