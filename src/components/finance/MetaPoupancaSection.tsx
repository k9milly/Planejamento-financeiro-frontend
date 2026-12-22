import { useState } from "react";
import { Plus, Target, Trash2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { ConfirmarExclusao } from "@/components/finance/ConfirmarExclusao";
import { usePeriod } from "@/components/finance/period-context";
import {
  useCriarMetaPoupanca,
  useExcluirMetaPoupanca,
  useMetasAtivas,
} from "@/hooks/useMetasPoupanca";
import { useWishlist } from "@/hooks/useWishlist";
import type { MetaAtivaMensal, MetaAtivaPrazo, TipoMetaPoupanca } from "@/lib/api-client";
import { formatBRL } from "@/lib/finance-data";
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

const selectCls =
  "h-9 rounded-lg border border-border bg-surface-2 px-3 text-sm outline-none focus:ring-2 focus:ring-ring";

function Bar({ percent }: { percent: number }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
      <div
        className="h-full rounded-full bg-primary"
        style={{ width: `${Math.min(percent, 100)}%` }}
      />
    </div>
  );
}

type FormState = {
  tipo: TipoMetaPoupanca;
  nome: string;
  valorAlvo: string;
  dataAlvo: string;
  wishlistItemId: string;
};

function emptyForm(): FormState {
  return { tipo: "mensal", nome: "", valorAlvo: "", dataAlvo: "", wishlistItemId: "" };
}

type BlocoMetaProps =
  | { tipo: "mensal"; meta: MetaAtivaMensal; onDesativar: () => void }
  | { tipo: "prazo"; meta: MetaAtivaPrazo; onDesativar: () => void };

/** Uma meta ativa, com seu progresso — várias podem coexistir por tipo desde
 * o ADR-13, então isto se repete N vezes em vez de aparecer uma vez por tipo. */
function BlocoMeta(props: BlocoMetaProps) {
  const rotuloPadrao = props.tipo === "mensal" ? "Meta mensal" : "Meta com prazo";
  const titulo = props.meta.nome ?? rotuloPadrao;

  return (
    <div>
      <div className="mb-2 flex items-center justify-between text-sm">
        <span>{titulo}</span>
        <div className="flex items-center gap-2">
          <span className="tabular-nums text-muted-foreground">
            {props.tipo === "mensal"
              ? `${formatBRL(props.meta.guardadoNoMes)} / ${formatBRL(props.meta.valorAlvo)}`
              : `${formatBRL(props.meta.guardadoAcumulado)} / ${formatBRL(props.meta.valorAlvo)}`}
          </span>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Desativar ${titulo}`}
            onClick={props.onDesativar}
          >
            <Trash2 size={14} className="text-expense" />
          </Button>
        </div>
      </div>
      <Bar percent={props.meta.percentual} />
      <p className="mt-1 text-xs text-muted-foreground">
        {props.tipo === "mensal"
          ? `${props.meta.percentual.toFixed(0)}% guardado este mês`
          : `${props.meta.percentual.toFixed(0)}% concluído • ${
              props.meta.diasRestantes >= 0
                ? `faltam ${props.meta.diasRestantes} dias`
                : `${Math.abs(props.meta.diasRestantes)} dias em atraso`
            }`}
      </p>
    </div>
  );
}

/**
 * Metas de poupança (ADR-06, listas desde o ADR-13) — várias metas do mesmo
 * tipo podem estar ativas ao mesmo tempo; o progresso vem pronto do backend,
 * nunca resomado aqui. Mora em Configurações → Perfil e em `/metas` (mesma
 * entidade, mesmo componente — não duplicar a lógica em dois lugares).
 */
export function MetaPoupancaSection() {
  const { year } = usePeriod();
  const { data, isLoading, isError, error, refetch } = useMetasAtivas();
  const { data: itensWishlist = [] } = useWishlist(year);
  const criar = useCriarMetaPoupanca();
  const excluir = useExcluirMetaPoupanca();

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [confirmando, setConfirmando] = useState<{ id: string; rotulo: string } | null>(null);

  // Mesmo padrão de "itens ativos" usado em outros seletores do projeto —
  // um desejo já comprado não é mais algo pra juntar dinheiro.
  const itensDisponiveis = itensWishlist.filter((i) => !i.comprado);

  function openNew() {
    setForm(emptyForm());
    setOpen(true);
  }

  function salvar() {
    const valorAlvo = Number(form.valorAlvo.replace(",", "."));
    if (!valorAlvo || valorAlvo <= 0) {
      toast.error("Informe um valor-alvo válido.");
      return;
    }
    if (form.tipo === "prazo" && !form.dataAlvo) {
      toast.error("Meta com prazo precisa de uma data-alvo.");
      return;
    }
    criar
      .mutateAsync({
        tipo: form.tipo,
        valorAlvo,
        ...(form.tipo === "prazo" ? { dataAlvo: form.dataAlvo } : {}),
        ...(form.nome.trim() ? { nome: form.nome.trim() } : {}),
        ...(form.wishlistItemId ? { wishlistItemId: form.wishlistItemId } : {}),
      })
      .then(() => {
        toast.success("Meta criada.");
        setOpen(false);
      })
      .catch((e) => toast.error(e instanceof Error ? e.message : "Não foi possível criar a meta."));
  }

  function confirmarRemocao() {
    if (!confirmando) return;
    excluir
      .mutateAsync(confirmando.id)
      .then(() => {
        toast.success("Meta desativada.");
        setConfirmando(null);
      })
      .catch((e) => toast.error(e instanceof Error ? e.message : "Não foi possível desativar."));
  }

  const semNenhuma = !isLoading && !isError && !data?.mensais.length && !data?.prazos.length;

  return (
    <section className="panel p-5">
      <header className="mb-5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Target size={18} className="text-primary" />
          <h2 className="text-base font-semibold">Meta de poupança</h2>
        </div>
        <Button variant="outline" size="sm" className="gap-1" onClick={openNew}>
          <Plus size={14} /> Nova meta
        </Button>
      </header>

      <div className="space-y-5">
        {data?.mensais.map((meta) => (
          <BlocoMeta
            key={meta.id}
            tipo="mensal"
            meta={meta}
            onDesativar={() =>
              setConfirmando({ id: meta.id, rotulo: meta.nome ? `"${meta.nome}"` : "meta mensal" })
            }
          />
        ))}

        {data?.prazos.map((meta) => (
          <BlocoMeta
            key={meta.id}
            tipo="prazo"
            meta={meta}
            onDesativar={() =>
              setConfirmando({
                id: meta.id,
                rotulo: meta.nome ? `"${meta.nome}"` : "meta com prazo",
              })
            }
          />
        ))}

        {isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
        {isError && (
          <div className="flex items-center justify-between gap-3 text-sm">
            <p className="text-expense">
              {error instanceof Error ? error.message : "Não foi possível carregar a meta."}
            </p>
            <Button variant="ghost" size="sm" onClick={() => refetch()}>
              Tentar de novo
            </Button>
          </div>
        )}
        {semNenhuma && (
          <p className="text-sm text-muted-foreground">
            Nenhuma meta ativa — crie uma meta mensal ou com prazo.
          </p>
        )}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="bg-card">
          <DialogHeader>
            <DialogTitle>
              {form.tipo === "mensal" ? "Nova meta mensal" : "Nova meta com prazo"}
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="meta-tipo">Tipo</Label>
              <select
                id="meta-tipo"
                className={selectCls}
                value={form.tipo}
                onChange={(e) => setForm({ ...form, tipo: e.target.value as TipoMetaPoupanca })}
              >
                <option value="mensal">Mensal (recorrente)</option>
                <option value="prazo">Com prazo</option>
              </select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="meta-nome">Nome (opcional)</Label>
              <Input
                id="meta-nome"
                value={form.nome}
                onChange={(e) => setForm({ ...form, nome: e.target.value })}
                placeholder="Ex.: Viagem de fim de ano"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="meta-valor">Valor-alvo (R$)</Label>
              <Input
                id="meta-valor"
                inputMode="decimal"
                value={form.valorAlvo}
                onChange={(e) => setForm({ ...form, valorAlvo: e.target.value })}
              />
            </div>
            {form.tipo === "prazo" && (
              <div className="grid gap-2">
                <Label htmlFor="meta-data">Data-alvo</Label>
                <Input
                  id="meta-data"
                  type="date"
                  value={form.dataAlvo}
                  onChange={(e) => setForm({ ...form, dataAlvo: e.target.value })}
                />
              </div>
            )}
            <div className="grid gap-2">
              <Label htmlFor="meta-wishlist">Vincular a um item da wishlist (opcional)</Label>
              <select
                id="meta-wishlist"
                className={selectCls}
                value={form.wishlistItemId}
                onChange={(e) => setForm({ ...form, wishlistItemId: e.target.value })}
              >
                <option value="">Nenhum</option>
                {itensDisponiveis.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.desejo}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={salvar} disabled={criar.isPending}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmarExclusao
        aberto={confirmando !== null}
        aoFechar={() => setConfirmando(null)}
        titulo="Desativar meta de poupança?"
        rotuloConfirmar="Desativar"
        confirmando={excluir.isPending}
        aoConfirmar={confirmarRemocao}
      >
        {confirmando && (
          <p>
            A meta {confirmando.rotulo} nunca é apagada de verdade — ela vira histórico, do mesmo
            jeito que acontece ao ser substituída por uma nova.
          </p>
        )}
      </ConfirmarExclusao>
    </section>
  );
}
