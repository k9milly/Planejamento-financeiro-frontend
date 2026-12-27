import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api, type ContaAtualizarDados } from "@/lib/api-client";
import type { TipoConta } from "@/lib/finance-data";

/** Metadados só — sem saldo/fatura (ver nota em `lib/finance-data.ts::Conta`). */
export function useContas() {
  return useQuery({
    queryKey: ["contas"],
    queryFn: () => api.listarContas(),
    staleTime: 60_000,
  });
}

export function useCriarConta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dados: {
      nome: string;
      cor?: string;
      tipo?: TipoConta;
      diaVencimentoFatura?: number | null;
      diaFechamentoFatura?: number | null;
    }) => api.criarConta(dados),
    // O saldo de uma conta nova mora no resumo, não em `/contas` — invalida
    // as duas chaves (ADR-02, Fase 2, item 5).
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["contas"] });
      qc.invalidateQueries({ queryKey: ["resumo"] });
    },
  });
}

/**
 * Mudar os dias de um cartão muda o vencimento que as faturas e os alertas
 * mostram. `["contas"]` cobre também o histórico dos dias, que mora embaixo dela.
 */
function invalidarContaEFaturas(qc: QueryClient) {
  for (const chave of ["contas", "resumo", "fatura", "alertas"]) {
    qc.invalidateQueries({ queryKey: [chave] });
  }
}

export function useAtualizarConta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, dados }: { id: string; dados: ContaAtualizarDados }) =>
      api.atualizarConta(id, dados),
    onSuccess: () => invalidarContaEFaturas(qc),
  });
}

/** O histórico dos dias de um cartão (ADR-23). */
export function useCiclosDeFatura(contaId: string | undefined) {
  return useQuery({
    queryKey: ["contas", contaId, "ciclos"],
    queryFn: () => api.listarCiclosDeFatura(contaId!),
    enabled: contaId !== undefined,
  });
}

export function useDesfazerMudancaDeDia(contaId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (cicloId: string) => api.desfazerMudancaDeDia(contaId!, cicloId),
    onSuccess: () => invalidarContaEFaturas(qc),
  });
}

export function useExcluirConta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.excluirConta(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["contas"] });
      qc.invalidateQueries({ queryKey: ["resumo"] });
    },
  });
}
