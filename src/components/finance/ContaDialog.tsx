import { useEffect, useState } from "react";
import { HistoricoDosDias } from "@/components/finance/HistoricoDosDias";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAtualizarConta, useCiclosDeFatura, useCriarConta } from "@/hooks/useContas";
import type { ContaAtualizarDados } from "@/lib/api-client";
import { lerDia, mesSeguinte, opcoesDeFatura } from "@/lib/dias-do-cartao";
import type { Conta, TipoConta } from "@/lib/finance-data";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

const selectCls =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

const paraCampo = (dia: number | null | undefined) => (dia != null ? String(dia) : "");

/**
 * Formulário de conta: nova ou em edição (Configurações → Contas).
 *
 * Num cartão que já existe, mudar o vencimento ou o fechamento pergunta **a
 * partir de qual fatura** os dias valem (ADR-23, 17a). Só os dias que mudaram
 * são enviados: num cartão com histórico, o backend recusa um dia sem
 * `vigente_desde`, e isso não pode atrapalhar quem só trocou o nome.
 */
export function ContaDialog({
  conta,
  onFechar,
}: {
  /** Ausente = conta nova. */
  conta?: Conta | undefined;
  onFechar: () => void;
}) {
  const criar = useCriarConta();
  const atualizar = useAtualizarConta();
  const eraCartao = conta?.tipo === "cartao_credito";
  const ciclos = useCiclosDeFatura(eraCartao ? conta.id : undefined);

  const [nome, setNome] = useState(conta?.nome ?? "");
  const [cor, setCor] = useState(conta?.cor ?? "#820ad1");
  const [tipo, setTipo] = useState<TipoConta>(conta?.tipo ?? "corrente");
  const [vencimento, setVencimento] = useState(
    eraCartao ? paraCampo(conta.diaVencimentoFatura) : "10",
  );
  const [fechamento, setFechamento] = useState(paraCampo(conta?.diaFechamentoFatura));
  const [escolha, setEscolha] = useState<"inicio" | "fatura">("fatura");
  const [hoje] = useState(() => new Date());
  const [fatura, setFatura] = useState(() => mesSeguinte(hoje));

  // Desfazer uma mudança troca os dias que valem hoje: os campos acompanham,
  // senão a tela mostraria o dia antigo e o salvaria de volta.
  const vencimentoSalvo = conta?.diaVencimentoFatura;
  const fechamentoSalvo = conta?.diaFechamentoFatura;
  useEffect(() => {
    if (!eraCartao) return;
    setVencimento(paraCampo(vencimentoSalvo));
    setFechamento(paraCampo(fechamentoSalvo));
  }, [eraCartao, vencimentoSalvo, fechamentoSalvo]);

  const ehCartao = tipo === "cartao_credito";
  const diaVencimento = lerDia(vencimento);
  const diaFechamento = lerDia(fechamento);
  const mudouVencimento = diaVencimento !== (vencimentoSalvo ?? null);
  const mudouFechamento = diaFechamento !== (fechamentoSalvo ?? null);
  const perguntarVigencia = eraCartao && ehCartao && (mudouVencimento || mudouFechamento);

  // "Corrigir desde o início" só existe sem mudanças registradas (só a linha
  // base). Sem saber ainda, não se oferece.
  const podeCorrigir = ciclos.data?.length === 1;
  const escolhaValida = podeCorrigir ? escolha : "fatura";

  function salvar() {
    if (!nome.trim()) {
      toast.error("Informe o nome da conta.");
      return;
    }
    if (ehCartao) {
      if (diaVencimento == null) {
        toast.error("Informe o dia de vencimento (1 a 31).");
        return;
      }
      if (diaFechamento === undefined) {
        toast.error("O dia de fechamento vai de 1 a 31.");
        return;
      }
    }
    const basico = { nome: nome.trim(), cor, tipo };

    let pedido: Promise<Conta>;
    if (!conta) {
      pedido = criar.mutateAsync({
        ...basico,
        // Cartão novo não tem histórico: não se pergunta "a partir de quando".
        diaVencimentoFatura: ehCartao ? diaVencimento! : null,
        ...(ehCartao && diaFechamento != null ? { diaFechamentoFatura: diaFechamento } : {}),
      });
    } else {
      const dados: ContaAtualizarDados = { ...basico };
      if (eraCartao && ehCartao) {
        if (mudouVencimento) dados.diaVencimentoFatura = diaVencimento!;
        if (mudouFechamento) dados.diaFechamentoFatura = diaFechamento!;
        if (perguntarVigencia && escolhaValida === "fatura") dados.vigenteDesde = fatura;
      } else if (ehCartao) {
        dados.diaVencimentoFatura = diaVencimento!;
        if (diaFechamento != null) dados.diaFechamentoFatura = diaFechamento;
      } else if (eraCartao) {
        // Deixou de ser cartão: os dois dias saem, ou o backend recusa.
        dados.diaVencimentoFatura = null;
        dados.diaFechamentoFatura = null;
      }
      pedido = atualizar.mutateAsync({ id: conta.id, dados });
    }

    pedido
      .then(() => {
        toast.success(conta ? "Conta atualizada." : "Conta criada.");
        onFechar();
      })
      // Não fecha no erro: a mensagem é a do servidor, e a pessoa corrige ali.
      .catch((e) =>
        toast.error(e instanceof Error ? e.message : "Não foi possível salvar a conta."),
      );
  }

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && onFechar()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto bg-card">
        <DialogHeader>
          <DialogTitle>{conta ? "Editar conta" : "Nova conta"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor="conta-nome">Nome</Label>
            <Input
              id="conta-nome"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex.: Nubank"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="conta-cor">Cor</Label>
            <Input
              id="conta-cor"
              type="color"
              value={cor}
              onChange={(e) => setCor(e.target.value)}
              className="h-9 w-full p-1"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="conta-tipo">Tipo</Label>
            <select
              id="conta-tipo"
              className={selectCls}
              value={tipo}
              onChange={(e) => setTipo(e.target.value as TipoConta)}
            >
              <option value="corrente">Conta corrente</option>
              <option value="cartao_credito">Cartão de crédito</option>
            </select>
          </div>

          {ehCartao && (
            <>
              <div className="grid content-start gap-2">
                <Label htmlFor="conta-dia">Dia de vencimento</Label>
                <Input
                  id="conta-dia"
                  type="number"
                  min={1}
                  max={31}
                  value={vencimento}
                  onChange={(e) => setVencimento(e.target.value)}
                />
              </div>
              <div className="grid content-start gap-2">
                <Label htmlFor="conta-fechamento">Dia de fechamento da fatura</Label>
                <Input
                  id="conta-fechamento"
                  type="number"
                  min={1}
                  max={31}
                  value={fechamento}
                  onChange={(e) => setFechamento(e.target.value)}
                  aria-describedby="ajuda-fechamento"
                />
                <p id="ajuda-fechamento" className="text-xs text-muted-foreground">
                  Opcional. O dia em que o banco fecha a fatura.
                </p>
              </div>
            </>
          )}

          {perguntarVigencia && (
            <fieldset className="grid gap-2 sm:col-span-2">
              <legend className="mb-2 text-sm font-medium">
                A partir de qual fatura esses dias valem?
              </legend>
              {podeCorrigir && (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="vigencia"
                    checked={escolhaValida === "inicio"}
                    onChange={() => setEscolha("inicio")}
                  />
                  Corrigir desde o início (foi erro de cadastro)
                </label>
              )}
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="vigencia"
                    checked={escolhaValida === "fatura"}
                    onChange={() => setEscolha("fatura")}
                  />
                  A partir da fatura de
                </label>
                <select
                  aria-label="Primeira fatura com os dias novos"
                  className={cn(selectCls, "w-auto")}
                  value={fatura}
                  onChange={(e) => {
                    setFatura(e.target.value);
                    setEscolha("fatura");
                  }}
                >
                  {opcoesDeFatura(hoje).map((o) => (
                    <option key={o.valor} value={o.valor}>
                      {o.rotulo}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-xs text-muted-foreground">
                A fatura leva o nome do mês em que vence.
              </p>
            </fieldset>
          )}

          {eraCartao && ehCartao && <HistoricoDosDias contaId={conta.id} />}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onFechar}>
            Cancelar
          </Button>
          <Button onClick={salvar} disabled={criar.isPending || atualizar.isPending}>
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
