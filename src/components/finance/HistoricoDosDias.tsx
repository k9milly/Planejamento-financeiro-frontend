import { useState } from "react";
import { ConfirmarExclusao } from "@/components/finance/ConfirmarExclusao";
import { Button } from "@/components/ui/button";
import { useCiclosDeFatura, useDesfazerMudancaDeDia } from "@/hooks/useContas";
import type { CicloFatura } from "@/lib/api-client";
import { descreverCiclo } from "@/lib/dias-do-cartao";
import { toast } from "@/lib/toast";

/**
 * Os dias de um cartão ao longo do tempo (ADR-23, 17a), do mais antigo ao mais
 * novo. A primeira linha é a base (sem `id`): vale desde o início e não se apaga.
 */
export function HistoricoDosDias({ contaId }: { contaId: string }) {
  const { data: ciclos, isError, refetch } = useCiclosDeFatura(contaId);
  const desfazer = useDesfazerMudancaDeDia(contaId);
  const [desfazendo, setDesfazendo] = useState<CicloFatura | null>(null);

  function confirmar() {
    if (!desfazendo?.id) return;
    desfazer
      .mutateAsync(desfazendo.id)
      .then(() => {
        toast.success("Mudança desfeita.");
        setDesfazendo(null);
      })
      // Não fecha no erro: a mensagem do servidor precisa continuar visível.
      .catch((e) =>
        toast.error(e instanceof Error ? e.message : "Não foi possível desfazer a mudança."),
      );
  }

  return (
    <div className="grid gap-2 border-t border-border pt-3 sm:col-span-2">
      <p className="text-sm font-medium">Histórico dos dias</p>
      {ciclos ? (
        <ul className="space-y-1" aria-label="Histórico dos dias">
          {ciclos.map((ciclo) => (
            <li
              key={ciclo.id ?? "base"}
              className="flex items-center gap-2 text-xs text-muted-foreground"
            >
              <span className="min-w-0 flex-1">{descreverCiclo(ciclo)}</span>
              {ciclo.id !== null && (
                <Button
                  variant="link"
                  size="sm"
                  className="h-auto p-0 text-xs"
                  onClick={() => setDesfazendo(ciclo)}
                >
                  Desfazer
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : isError ? (
        <p className="text-xs text-muted-foreground">
          Não foi possível carregar o histórico.{" "}
          <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => refetch()}>
            Tentar de novo
          </Button>
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">Carregando histórico…</p>
      )}

      <ConfirmarExclusao
        aberto={desfazendo !== null}
        aoFechar={() => setDesfazendo(null)}
        titulo="Desfazer mudança?"
        confirmando={desfazer.isPending}
        aoConfirmar={confirmar}
        rotuloConfirmar="Desfazer"
        rotuloPendente="Desfazendo…"
      >
        {desfazendo && (
          <>
            <p>
              <strong>{descreverCiclo(desfazendo)}</strong>
            </p>
            <p>As faturas voltam a usar os dias anteriores.</p>
          </>
        )}
      </ConfirmarExclusao>
    </div>
  );
}
