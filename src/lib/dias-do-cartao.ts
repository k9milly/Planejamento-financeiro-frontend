/**
 * Os dias de fechamento e vencimento de um cartão (ADR-23, 17a): as regras da
 * tela, sem React.
 *
 * Uma fatura leva o nome do mês do **vencimento** (fecha 25/09, vence 02/10 =
 * fatura de outubro). É esse mês que vai em `vigente_desde`, como "AAAA-MM".
 */
import type { CicloFatura } from "@/lib/api-client";
import { MONTHS } from "@/lib/finance-data";

/** Campo vazio → `null`; inteiro de 1 a 31 → o número; qualquer outra coisa → `undefined`. */
export function lerDia(texto: string): number | null | undefined {
  const limpo = texto.trim();
  if (limpo === "") return null;
  if (!/^\d{1,2}$/.test(limpo)) return undefined;
  const dia = Number(limpo);
  return dia >= 1 && dia <= 31 ? dia : undefined;
}

const paraTexto = (ano: number, indiceDoMes: number) => {
  // `Date` acerta a virada do ano (mês 12 vira janeiro do ano seguinte).
  const d = new Date(ano, indiceDoMes, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

export const mesSeguinte = (hoje: Date) => paraTexto(hoje.getFullYear(), hoje.getMonth() + 1);

/** As faturas que dá para escolher: dois anos para trás e dois para a frente. */
export function opcoesDeFatura(hoje: Date): { valor: string; rotulo: string }[] {
  return Array.from({ length: 49 }, (_, i) => {
    const valor = paraTexto(hoje.getFullYear(), hoje.getMonth() - 24 + i);
    const [ano, mes] = valor.split("-");
    return { valor, rotulo: `${MONTHS[Number(mes) - 1]} de ${ano}` };
  });
}

/** "2027-03" → "mar/2027". */
export function rotuloCurto(vigenteDesde: string): string {
  const [ano, mes] = vigenteDesde.split("-");
  return `${(MONTHS[Number(mes) - 1] ?? "").slice(0, 3).toLowerCase()}/${ano}`;
}

/** "Desde o início: fecha dia 25, vence dia 2". */
export function descreverCiclo(ciclo: CicloFatura): string {
  const quando = ciclo.vigenteDesde
    ? `A partir de ${rotuloCurto(ciclo.vigenteDesde)}`
    : "Desde o início";
  const fecha =
    ciclo.diaFechamento != null ? `fecha dia ${ciclo.diaFechamento}` : "sem dia de fechamento";
  const vence =
    ciclo.diaVencimento != null ? `vence dia ${ciclo.diaVencimento}` : "sem dia de vencimento";
  return `${quando}: ${fecha}, ${vence}`;
}
