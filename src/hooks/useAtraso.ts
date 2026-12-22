import { useEffect, useState } from "react";

/**
 * Devolve `valor` só depois de ele ficar `ms` milissegundos sem mudar.
 *
 * Serve para campos digitados que disparam uma consulta ao servidor (os
 * filtros de valor): sem isso, cada tecla ("1", "15", "150") faria uma consulta.
 */
export function useAtraso<T>(valor: T, ms: number): T {
  const [atrasado, setAtrasado] = useState(valor);
  useEffect(() => {
    const relogio = setTimeout(() => setAtrasado(valor), ms);
    return () => clearTimeout(relogio);
  }, [valor, ms]);
  return atrasado;
}
