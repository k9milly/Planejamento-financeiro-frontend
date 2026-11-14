import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ErroApi } from "@/lib/api-client";

export function useFatura(ano: number, cartaoId: string | undefined, mes: number) {
  return useQuery({
    queryKey: ["fatura", ano, cartaoId, mes],
    queryFn: () => api.fatura(ano, cartaoId!, mes),
    enabled: !!cartaoId,
    // Erro de cliente (4xx) não passa sozinho: repetir só atrasaria a mensagem
    // de erro. Falha de rede/servidor ainda ganha uma segunda chance.
    retry: (tentativas, erro) =>
      !(erro instanceof ErroApi && erro.status >= 400 && erro.status < 500) && tentativas < 2,
  });
}

function invalidarTudo(qc: ReturnType<typeof useQueryClient>, ano: number, cartaoId: string) {
  qc.invalidateQueries({ queryKey: ["fatura", ano, cartaoId] });
  qc.invalidateQueries({ queryKey: ["resumo", ano] });
  // Pagar/desfazer muda se esta fatura aparece em GET /alertas (ADR-06).
  qc.invalidateQueries({ queryKey: ["alertas"] });
}

export function usePagarFatura(ano: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      cartaoId,
      mes,
      contaPagamentoId,
    }: {
      cartaoId: string;
      mes: number;
      contaPagamentoId?: string;
    }) => api.pagarFatura(ano, cartaoId, mes, contaPagamentoId),
    onSuccess: (_dados, variaveis) => invalidarTudo(qc, ano, variaveis.cartaoId),
  });
}

export function useDesfazerFatura(ano: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ cartaoId, mes }: { cartaoId: string; mes: number }) =>
      api.desfazerFatura(ano, cartaoId, mes),
    onSuccess: (_dados, variaveis) => invalidarTudo(qc, ano, variaveis.cartaoId),
  });
}
