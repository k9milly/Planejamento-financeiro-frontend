import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, type CompraParceladaCriarDados } from "@/lib/api-client";

// Uma compra parcelada pode cruzar a virada de ano (parcelas em anos
// diferentes), e a API não diz de antemão quais anos são afetados — invalida
// os prefixos inteiros, igual `useCaixinhas.ts` já faz por um motivo parecido,
// em vez de tentar acertar só o ano da tela atual.
function invalidarTudo(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ["lancamentos"] });
  qc.invalidateQueries({ queryKey: ["resumo"] });
  // As parcelas no crédito caem em faturas (e podem gerar alerta de vencimento).
  qc.invalidateQueries({ queryKey: ["fatura"] });
  qc.invalidateQueries({ queryKey: ["alertas"] });
}

export function useCriarCompraParcelada(ano: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dados: CompraParceladaCriarDados) => api.criarCompraParcelada(ano, dados),
    onSuccess: () => invalidarTudo(qc),
  });
}

export function useExcluirCompraParcelada(ano: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.excluirCompraParcelada(ano, id),
    onSuccess: () => invalidarTudo(qc),
  });
}
