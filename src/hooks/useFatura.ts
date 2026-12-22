import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ErroApi, type FaturaPagarDados } from "@/lib/api-client";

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

/**
 * Pagar muda bem mais que a fatura: é um lançamento novo (transferência ou
 * entrada), então a lista, o resumo (saldos, entradas) e os alertas também.
 * Desfazer um pagamento é apagar o lançamento — e `useExcluirLancamento` já
 * invalida tudo isso, então não há hook de "desfazer" aqui (ADR-22).
 */
function invalidarTudo(qc: ReturnType<typeof useQueryClient>, ano: number, cartaoId: string) {
  qc.invalidateQueries({ queryKey: ["fatura", ano, cartaoId] });
  qc.invalidateQueries({ queryKey: ["lancamentos", ano] });
  qc.invalidateQueries({ queryKey: ["resumo", ano] });
  qc.invalidateQueries({ queryKey: ["alertas"] });
}

export function usePagarFatura(ano: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      cartaoId,
      mes,
      dados,
    }: {
      cartaoId: string;
      mes: number;
      dados: FaturaPagarDados;
    }) => api.pagarFatura(ano, cartaoId, mes, dados),
    onSuccess: (_dados, variaveis) => invalidarTudo(qc, ano, variaveis.cartaoId),
  });
}
