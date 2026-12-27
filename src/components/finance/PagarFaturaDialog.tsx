import { useState } from "react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFatura, usePagarFatura } from "@/hooks/useFatura";
import { lerValor } from "@/lib/filtros-lancamentos";
import { formatBRL, MONTHS, type Conta } from "@/lib/finance-data";

const selectCls =
  "h-9 rounded-lg border border-border bg-surface-2 px-3 text-sm outline-none focus:ring-2 focus:ring-ring";

const doisDigitos = (n: number) => String(n).padStart(2, "0");

/** Último dia do mês (1–12). `new Date(ano, mes, 0)`: o dia 0 do mês seguinte. */
const ultimoDiaDoMes = (ano: number, mes: number) => new Date(ano, mes, 0).getDate();

/** O vencimento dentro do mês da fatura; dia 31 num mês de 30 dias vira o dia 30. */
function dataDoVencimento(ano: number, mes: number, dia: number | null | undefined): string {
  const d = Math.min(dia ?? 1, ultimoDiaDoMes(ano, mes));
  return `${ano}-${doisDigitos(mes)}-${doisDigitos(d)}`;
}

/** Número para o campo de texto, no jeito de digitar do Brasil: `300,5` → "300,50". */
const paraCampo = (valor: number) => valor.toFixed(2).replace(".", ",");

/**
 * Diálogo "Pagar fatura" (spec, seção 28, ADR-22).
 *
 * - **Valor** já vem com o total em aberto e é editável: dá para pagar uma
 *   parte. "Restam R$ Y" quando é menos que o total; valor maior que o em
 *   aberto é avisado **antes** de enviar (o backend recusaria com 422).
 * - **Quem pagou:** "uma conta minha" (a conta padrão do cartão já vem marcada;
 *   o valor sai do saldo dela) ou "outra pessoa" (entra como entrada do mês,
 *   nenhuma conta perde saldo). Os campos de uma origem nunca vão junto com a
 *   outra: o backend **recusa** a mistura em vez de ignorar.
 * - **Data** fica atrás de "mudar data", com o vencimento como padrão, e só
 *   aceita dias do mês da fatura.
 * - "Confirmar pagamento" fica desligado enquanto a requisição anda: o toque
 *   duplo geraria dois pagamentos.
 *
 * Só fica habilitado com a fatura **carregada** e valor em aberto maior que
 * zero (seção 24): antes, com a fatura sem carregar, o valor caía para `R$ 0,00`
 * e o botão seguia ativo.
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

  // `null` = a pessoa ainda não mexeu: vale o padrão (o total em aberto).
  const [valorDigitado, setValorDigitado] = useState<string | null>(null);
  const [origem, setOrigem] = useState<"conta" | "terceiro">("conta");
  const contaPadrao = contasCorrentes.find((c) => c.id === cartao.contaPagamentoPadraoId);
  const [contaPagamentoId, setContaPagamentoId] = useState(
    contaPadrao?.id ?? contasCorrentes[0]?.id ?? "",
  );
  const [pagador, setPagador] = useState("");
  const [mudandoData, setMudandoData] = useState(false);
  // O dia vem da **fatura**, não da conta: o dia da conta é o de hoje, e o deste
  // mês pode ser outro (ADR-23).
  const vencimento = dataDoVencimento(ano, mes, fatura?.diaVencimento);
  const [dataDigitada, setData] = useState<string | null>(null);
  const data = dataDigitada ?? vencimento;

  const emAberto = fatura?.valorEmAberto ?? 0;
  const texto = valorDigitado ?? (fatura ? paraCampo(emAberto) : "");
  const lido = lerValor(texto);
  // Arredondado para centavos: é o que o backend aceita.
  const valor = typeof lido === "number" ? Math.round(lido * 100) / 100 : undefined;

  let erroDoValor: string | null = null;
  if (fatura && emAberto > 0) {
    if (lido === "invalido" || valor === undefined || valor <= 0) {
      erroDoValor = "Digite um valor maior que zero (ex.: 150 ou 150,50).";
    } else if (valor > emAberto + 0.004) {
      erroDoValor = `O valor é maior que o que está em aberto (${formatBRL(emAberto)}).`;
    }
  }
  const restante = valor !== undefined && !erroDoValor ? emAberto - valor : 0;

  const primeiroDia = `${ano}-${doisDigitos(mes)}-01`;
  const ultimoDia = `${ano}-${doisDigitos(mes)}-${doisDigitos(ultimoDiaDoMes(ano, mes))}`;
  const dataForaDoMes = mudandoData && (data < primeiroDia || data > ultimoDia);
  const semContaParaDebitar = origem === "conta" && !contaPagamentoId;

  const podePagar =
    !!fatura && emAberto > 0 && !erroDoValor && !dataForaDoMes && !semContaParaDebitar;

  function confirmar() {
    if (!podePagar || valor === undefined || pagar.isPending) return;
    pagar
      .mutateAsync({
        cartaoId: cartao.id,
        mes,
        dados: {
          origem,
          valor,
          ...(origem === "conta" ? { contaPagamentoId } : { pagador }),
          ...(mudandoData ? { data } : {}),
        },
      })
      .then(() => {
        toast.success(`Pagamento de ${formatBRL(valor)} registrado na ${cartao.nome}.`);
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
          <DialogDescription>
            Fatura de {(MONTHS[mes - 1] ?? "").toLowerCase()} de {ano}.
          </DialogDescription>
        </DialogHeader>

        {fatura ? (
          emAberto > 0 ? (
            <p className="text-sm text-muted-foreground">
              Valor em aberto:{" "}
              <span className="font-medium text-expense">{formatBRL(emAberto)}</span>.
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
          <Label htmlFor="valor-pagamento">Valor (R$)</Label>
          <Input
            id="valor-pagamento"
            inputMode="decimal"
            value={texto}
            disabled={!fatura || emAberto <= 0}
            onChange={(e) => setValorDigitado(e.target.value)}
            aria-invalid={!!erroDoValor}
            aria-describedby="valor-pagamento-ajuda"
          />
          <div id="valor-pagamento-ajuda" className="min-h-4 text-xs">
            {erroDoValor ? (
              <p role="alert" className="text-expense">
                {erroDoValor}
              </p>
            ) : restante > 0.004 ? (
              <p className="text-muted-foreground">
                Restam {formatBRL(restante)} depois deste pagamento.
              </p>
            ) : null}
          </div>
        </div>

        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Quem pagou?</legend>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="quem-pagou"
              checked={origem === "conta"}
              onChange={() => setOrigem("conta")}
            />
            Uma conta minha
          </label>
          {origem === "conta" && (
            <div className="ml-6 grid gap-2">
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
                    {c.id === cartao.contaPagamentoPadraoId ? " (padrão deste cartão)" : ""}
                  </option>
                ))}
              </select>
              {contasCorrentes.length === 0 && (
                <p role="alert" className="text-xs text-expense">
                  Você ainda não tem conta corrente. Cadastre uma, ou marque “Outra pessoa”.
                </p>
              )}
            </div>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="quem-pagou"
              checked={origem === "terceiro"}
              onChange={() => setOrigem("terceiro")}
            />
            Outra pessoa (pix, transferência…)
          </label>
          {origem === "terceiro" && (
            <div className="ml-6 grid gap-2">
              <Label htmlFor="pagador">Quem pagou? (opcional)</Label>
              <Input
                id="pagador"
                maxLength={80}
                value={pagador}
                onChange={(e) => setPagador(e.target.value)}
                placeholder="Ex.: Ana"
              />
              <p className="text-xs text-muted-foreground">
                Entra como entrada do mês. Nenhuma conta sua perde saldo.
              </p>
            </div>
          )}
        </fieldset>

        <div className="grid gap-2">
          {mudandoData ? (
            <>
              <Label htmlFor="data-pagamento">Data do pagamento</Label>
              <Input
                id="data-pagamento"
                type="date"
                min={primeiroDia}
                max={ultimoDia}
                value={data}
                onChange={(e) => setData(e.target.value)}
              />
              {dataForaDoMes && (
                <p role="alert" className="text-xs text-expense">
                  A data precisa estar em {doisDigitos(mes)}/{ano}, o mês da fatura.
                </p>
              )}
            </>
          ) : (
            <p className="text-xs text-muted-foreground">
              {/* Sem a fatura ainda não se sabe o dia: não mostrar um palpite. */}
              Data: vencimento{fatura ? ` (${vencimento.slice(8)}/${doisDigitos(mes)})` : ""}.{" "}
              <Button
                variant="link"
                size="sm"
                className="h-auto p-0 text-xs"
                onClick={() => setMudandoData(true)}
              >
                mudar data
              </Button>
            </p>
          )}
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
