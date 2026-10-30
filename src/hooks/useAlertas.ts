import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api-client";

/**
 * Consulta computada, sem cache demorado — vencimento muda pouco de um
 * minuto pro outro, mas pagar um gasto fixo/fatura deve tirar o alerta da
 * lista rápido. As mutações de pagar/desfazer (gasto fixo, fatura),
 * de lançamento e de importação invalidam `['alertas']` explicitamente; o
 * staleTime curto cobre o resto (a passagem do tempo também muda os
 * vencimentos, e o refetch ao focar a aba resolve).
 */
export function useAlertas() {
  return useQuery({
    queryKey: ["alertas"],
    queryFn: api.alertas,
    staleTime: 30_000,
  });
}
