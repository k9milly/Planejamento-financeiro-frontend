import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type FiltrosDeLancamentosApi } from "@/lib/api-client";
import type { Lancamento } from "@/lib/finance-data";

export type FiltrosLancamentos = FiltrosDeLancamentosApi;

/**
 * `habilitado: false` não consulta o servidor — usado quando o filtro está
 * inválido (valor mínimo maior que o máximo), que o servidor recusaria (422).
 */
export function useLancamentos(
  ano: number,
  filtros?: FiltrosLancamentos,
  { habilitado = true }: { habilitado?: boolean } = {},
) {
  return useQuery({
    queryKey: ["lancamentos", ano, filtros ?? {}],
    queryFn: () => api.listarLancamentos(ano, filtros),
    enabled: habilitado,
  });
}

/**
 * Mutação de escrita invalida lançamentos **e** resumo — todo lançamento muda
 * algum total. Também invalida o que o backend deriva de lançamentos: o saldo
 * da caixinha e o progresso da meta (guardado/retirado/rendimento, ADR-06 e
 * ADR-10), a fatura do cartão e os alertas de vencimento, e a situação do
 * gasto fixo (apagar o lançamento gerado por "pagar" a desfaz). Sem saber a
 * conta/cartão afetados aqui, usa os prefixos inteiros, como `useCaixinhas`.
 */
function invalidarTudo(qc: ReturnType<typeof useQueryClient>, ano: number) {
  qc.invalidateQueries({ queryKey: ["lancamentos", ano] });
  qc.invalidateQueries({ queryKey: ["resumo", ano] });
  qc.invalidateQueries({ queryKey: ["caixinhas"] });
  qc.invalidateQueries({ queryKey: ["metas-poupanca"] });
  qc.invalidateQueries({ queryKey: ["fatura", ano] });
  qc.invalidateQueries({ queryKey: ["alertas"] });
  qc.invalidateQueries({ queryKey: ["gastos-fixos", ano] });
}

export function useCriarLancamento(ano: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dados: Omit<Lancamento, "id">) => api.criarLancamento(ano, dados),
    onSuccess: () => invalidarTudo(qc, ano),
  });
}

export function useAtualizarLancamento(ano: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, dados }: { id: string; dados: Omit<Lancamento, "id"> }) =>
      api.atualizarLancamento(ano, id, dados),
    onSuccess: () => invalidarTudo(qc, ano),
  });
}

export function useExcluirLancamento(ano: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.excluirLancamento(ano, id),
    onSuccess: () => invalidarTudo(qc, ano),
  });
}
