import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Layers, Minus, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { AppShell } from "@/components/finance/AppShell";
import { ConfirmarExclusao } from "@/components/finance/ConfirmarExclusao";
import { CamposDeFiltros, PainelDeFiltros } from "@/components/finance/FiltrosDeLancamentos";
import { usePeriod } from "@/components/finance/period-context";
import { useAtraso } from "@/hooks/useAtraso";
import { useCaixinhas } from "@/hooks/useCaixinhas";
import { useCategorias } from "@/hooks/useCategorias";
import { useContas } from "@/hooks/useContas";
import { useCriarCompraParcelada, useExcluirCompraParcelada } from "@/hooks/useComprasParceladas";
import {
  useAtualizarLancamento,
  useCriarLancamento,
  useExcluirLancamento,
  useLancamentos,
} from "@/hooks/useLancamentos";
import type { CompraParceladaCriarDados, ModoJuros } from "@/lib/api-client";
import {
  formatBRL,
  formatDate,
  hojeLocal,
  MONTHS,
  ROTULO_FORMA_PAGAMENTO,
  ROTULO_TIPO_LANCAMENTO,
  type DestinoRendimento,
  type FormaPagamento,
  type Lancamento,
  type TipoLancamento,
} from "@/lib/finance-data";
import {
  FILTROS_VAZIOS,
  intervaloDeValor,
  paraFiltrosDaApi,
  resumirSelecao,
  type FiltrosDaTela,
} from "@/lib/filtros-lancamentos";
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
import { Switch } from "@/components/ui/switch";

const TIPOS: TipoLancamento[] = [
  "entrada",
  "saida",
  "estorno",
  "guardado",
  "retirado",
  "rendimento",
  "perda",
  "transferencia",
];
const FORMAS: FormaPagamento[] = ["debito", "pix", "dinheiro", "credito"];

interface LancamentosSearch {
  tipo?: TipoLancamento;
}

export const Route = createFileRoute("/lancamentos")({
  // ADR-07: o Dashboard linka pra cá com `?tipo=entrada`/`?tipo=saida` — só
  // semeia o filtro que a tela já tinha (`tipoFiltro`), não vira uma segunda
  // fonte de verdade sincronizada nos dois sentidos.
  validateSearch: (search: Record<string, unknown>): LancamentosSearch => {
    const tipo = search["tipo"];
    return typeof tipo === "string" && (TIPOS as string[]).includes(tipo)
      ? { tipo: tipo as TipoLancamento }
      : {};
  },
  head: () => ({
    meta: [
      { title: "Lançamentos | Planejamento Financeiro" },
      {
        name: "description",
        content: "Planilha interativa de receitas e despesas com busca, filtros e edição.",
      },
      { property: "og:title", content: "Lançamentos | Planejamento Financeiro" },
      {
        property: "og:description",
        content: "Cadastre, filtre e gerencie todos os seus lançamentos financeiros.",
      },
    ],
  }),
  component: LancamentosPage,
});

const selectCls =
  "h-9 rounded-lg border border-border bg-surface-2 px-3 text-sm outline-none focus:ring-2 focus:ring-ring";

type FormState = {
  data: string;
  descricao: string;
  valor: string;
  tipo: TipoLancamento;
  contaId: string;
  categoriaId: string;
  formaPagamento: FormaPagamento;
  contaDestinoId: string;
  destino: DestinoRendimento;
  caixinhaId: string;
  // Parcelamento no crédito (ADR-14) — só existe ao criar um lançamento novo,
  // nunca ao editar um já existente (uma parcela é editada como um
  // lançamento comum, ver nota em `save()`).
  parcelar: boolean;
  numeroParcelas: number;
  temJuros: boolean;
  modoJuros: ModoJuros;
  valorParcela: string;
  taxaJurosPct: string;
};

function emptyForm(contaId: string, categoriaId: string): FormState {
  return {
    data: hojeLocal(),
    descricao: "",
    valor: "",
    tipo: "saida",
    contaId,
    categoriaId,
    formaPagamento: "debito",
    contaDestinoId: "",
    destino: "conta",
    caixinhaId: "",
    parcelar: false,
    numeroParcelas: 2,
    temJuros: false,
    modoJuros: "valor",
    valorParcela: "",
    taxaJurosPct: "",
  };
}

function LancamentosPage() {
  const { month, year } = usePeriod();
  const { tipo: tipoDaUrl } = Route.useSearch();

  const { data: accounts = [], isLoading: carregandoContas } = useContas();
  const { data: categorias = [], isLoading: carregandoCategorias } = useCategorias();

  const [query, setQuery] = useState("");
  const [filtros, setFiltros] = useState<FiltrosDaTela>(() => ({
    ...FILTROS_VAZIOS,
    tipo: tipoDaUrl ?? "todos",
  }));
  const mudarFiltros = (parcial: Partial<FiltrosDaTela>) =>
    setFiltros((f) => ({ ...f, ...parcial }));

  // Categoria, tipo, forma de pagamento, conta, parceladas e faixa de valor
  // filtram no servidor (menos dado trafegado); busca por texto livre continua
  // no cliente — a API não tem busca por texto (seção 23 da spec). O valor é
  // digitado, então só consulta depois de uma pausa na digitação.
  const valorMin = useAtraso(filtros.valorMin, 400);
  const valorMax = useAtraso(filtros.valorMax, 400);
  const filtrosAplicados: FiltrosDaTela = { ...filtros, valorMin, valorMax };
  const intervalo = intervaloDeValor(filtrosAplicados);
  const { data: lancamentos = [], isLoading: carregandoLancamentos } = useLancamentos(
    year,
    paraFiltrosDaApi(filtrosAplicados, month),
    // Mínimo maior que o máximo o servidor recusa (422): avisa na tela e nem consulta.
    { habilitado: !intervalo.erro },
  );
  const criar = useCriarLancamento(year);
  const atualizar = useAtualizarLancamento(year);
  const excluirMutacao = useExcluirLancamento(year);
  const criarParcelada = useCriarCompraParcelada(year);
  const excluirCompra = useExcluirCompraParcelada(year);

  const categoriaPorId = (id: string | undefined) => categorias.find((c) => c.id === id);
  const contaPorId = (id: string | undefined) => accounts.find((a) => a.id === id);

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Lancamento | null>(null);
  const [confirmando, setConfirmando] = useState<Lancamento | null>(null);
  const [confirmandoCompra, setConfirmandoCompra] = useState<Lancamento | null>(null);
  const [form, setForm] = useState<FormState>(() =>
    emptyForm(accounts[0]?.id ?? "", categorias[0]?.id ?? ""),
  );

  const ehSaida = form.tipo === "saida";
  // Estorno (ADR-21): dinheiro que voltou de uma compra. Entra numa conta
  // corrente (o saldo sobe) ou num cartão (a fatura cai) e abate o gasto de uma
  // categoria. Não tem forma de pagamento, parcelamento nem caixinha.
  const ehEstorno = form.tipo === "estorno";
  const ehTransferencia = form.tipo === "transferencia";
  const ehRendimentoOuPerda = form.tipo === "rendimento" || form.tipo === "perda";
  // Onde uma caixinha faz sentido (ADR-10, `mexe_na_reserva` no backend):
  // guardado/retirado sempre, rendimento/perda só quando o destino é
  // "guardado" — o resto (entrada, saída, transferência entre contas) não
  // mexe na reserva, então não tem caixinha.
  const mexeNaReserva =
    form.tipo === "guardado" ||
    form.tipo === "retirado" ||
    (ehRendimentoOuPerda && form.destino === "guardado");

  const { data: caixinhasDaConta = [], isLoading: carregandoCaixinhas } = useCaixinhas(
    form.contaId,
  );

  // Parcelamento (ADR-14) só existe na criação, e só quando a saída é no
  // crédito — mesma condição que já filtra as contas para cartão.
  const podeParcelar = !editing && ehSaida && form.formaPagamento === "credito";
  const usarValorParcela =
    podeParcelar && form.parcelar && form.temJuros && form.modoJuros === "valor";

  // Se a condição deixar de valer (trocou tipo/forma, ou entrou em modo de
  // edição) com o alternador ligado, desliga sozinho — mesmo padrão das
  // outras realinhagens desta tela.
  useEffect(() => {
    if (!podeParcelar && form.parcelar) {
      setForm((f) => ({ ...f, parcelar: false }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [podeParcelar]);

  // Cartão só entra quando a saída é no crédito — nas demais combinações a
  // conta tem que ser corrente (mesma regra do domínio real, ver ADR-0002
  // do backend: crédito exige cartão, o resto exige conta corrente).
  // Estorno é o único tipo que vale nas duas: no corrente o dinheiro volta, no
  // cartão a dívida cai.
  const contasValidas = useMemo(
    () =>
      accounts.filter((a) =>
        ehEstorno
          ? true
          : ehSaida && form.formaPagamento === "credito"
            ? a.tipo === "cartao_credito"
            : a.tipo === "corrente",
      ),
    [accounts, ehEstorno, ehSaida, form.formaPagamento],
  );
  const contaDoForm = accounts.find((a) => a.id === form.contaId);
  // O estorno num cartão abate a fatura do mês da DATA do estorno.
  const mesDaFaturaAbatida = Number(form.data.slice(5, 7));

  // Se trocar tipo/forma de pagamento deixar a conta escolhida inválida
  // (ex.: estava um cartão selecionado e a forma virou "pix"), realinha
  // sozinho para a primeira conta que ainda faz sentido.
  useEffect(() => {
    if (!contasValidas.some((a) => a.id === form.contaId)) {
      // Devolve o MESMO estado quando a conta não muda. Enquanto as contas
      // carregam, a lista é vazia e `contaId` já é "": sem isto, cada render
      // criava um estado novo, que rodava este efeito de novo, sem fim.
      setForm((f) => {
        const contaId = contasValidas[0]?.id ?? "";
        return f.contaId === contaId ? f : { ...f, contaId };
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contasValidas]);

  // Mesma ideia, para a caixinha: se o tipo deixar de mexer na reserva, ou
  // a conta trocar e a caixinha escolhida não for mais dela, limpa. Espera
  // a lista de caixinhas carregar antes de decidir — senão, ao abrir o
  // modal de edição, limparia a caixinha certa só porque a lista ainda
  // estava vazia (carregando).
  useEffect(() => {
    if (carregandoCaixinhas) return;
    if (!mexeNaReserva || !caixinhasDaConta.some((c) => c.id === form.caixinhaId)) {
      setForm((f) => (f.caixinhaId ? { ...f, caixinhaId: "" } : f));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mexeNaReserva, caixinhasDaConta, carregandoCaixinhas]);

  // Com o intervalo de valor inválido a consulta fica desligada, mas o React
  // Query ainda guarda a lista de antes (a mesma consulta, sem filtro de valor):
  // não mostra essa lista com um aviso por cima, que pareceria resultado.
  const visiveis = intervalo.erro ? [] : lancamentos;
  const rows = useMemo(
    () =>
      [...visiveis]
        .filter((t) =>
          query
            ? `${t.descricao} ${categoriaPorId(t.categoriaId)?.nome ?? ""}`
                .toLowerCase()
                .includes(query.toLowerCase())
            : true,
        )
        .sort((a, b) => b.data.localeCompare(a.data)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visiveis, query],
  );

  // Simplificação (ver ADR-01/api-client.ts): só entrada/saída entram nesse
  // rótulo de conferência local — guardado, retirado, rendimento, perda e
  // transferência têm efeitos que dependem de conta/destino, e os totais
  // autoritativos (KPIs) já vêm prontos de `useResumo` nas outras telas.
  // Vale para a seleção atual (filtros e busca), não para o mês inteiro.
  const resumo = resumirSelecao(rows);

  function openNew() {
    setEditing(null);
    setForm(
      emptyForm(accounts.find((a) => a.tipo === "corrente")?.id ?? "", categorias[0]?.id ?? ""),
    );
    setOpen(true);
  }

  function openEdit(tx: Lancamento) {
    setEditing(tx);
    setForm({
      data: tx.data,
      descricao: tx.descricao,
      valor: String(tx.valor),
      tipo: tx.tipo,
      contaId: tx.contaId,
      // Estorno sem categoria (a API aceita) não ganha uma categoria "de
      // brinde" ao ser editado: o usuário escolhe de propósito.
      categoriaId:
        tx.tipo === "estorno"
          ? (tx.categoriaId ?? "")
          : (tx.categoriaId ?? categorias[0]?.id ?? ""),
      formaPagamento: tx.formaPagamento ?? "debito",
      contaDestinoId: tx.contaDestinoId ?? "",
      destino: tx.destino ?? "conta",
      caixinhaId: tx.caixinhaId ?? "",
      // Parcelamento não existe na edição (ver `podeParcelar`) — uma parcela
      // já gravada é editada como um lançamento comum.
      parcelar: false,
      numeroParcelas: 2,
      temJuros: false,
      modoJuros: "valor",
      valorParcela: "",
      taxaJurosPct: "",
    });
    setOpen(true);
  }

  function save() {
    if (form.parcelar) {
      salvarParcelada();
      return;
    }
    const valor = Number(form.valor.replace(",", "."));
    if (!form.descricao.trim() || !valor || !form.contaId) {
      toast.error("Informe descrição, valor e conta válidos.");
      return;
    }
    // A API aceita estorno sem categoria, mas a tela pede: sem ela o valor não
    // sai do gasto de categoria nenhuma e o relatório não fecha.
    if (ehEstorno && !form.categoriaId) {
      toast.error("Escolha a categoria do estorno: é do gasto dela que o valor sai.");
      return;
    }
    if (ehTransferencia && !form.contaDestinoId) {
      toast.error("Escolha a conta de destino da transferência.");
      return;
    }
    // ADR-10: numa conta com caixinha, todo guardado/retirado precisa
    // apontar pra uma — o backend recusaria de qualquer forma, mas avisar
    // aqui poupa a viagem e mostra exatamente qual campo falta.
    if (mexeNaReserva && caixinhasDaConta.length > 0 && !form.caixinhaId) {
      toast.error("Esta conta tem caixinhas — escolha em qual este valor entra ou sai.");
      return;
    }

    const payload: Omit<Lancamento, "id"> = {
      data: form.data,
      descricao: form.descricao.trim(),
      valor,
      tipo: form.tipo,
      contaId: form.contaId,
      ...(ehSaida ? { categoriaId: form.categoriaId, formaPagamento: form.formaPagamento } : {}),
      // Sem forma de pagamento: o backend recusa (422) num estorno.
      ...(ehEstorno ? { categoriaId: form.categoriaId } : {}),
      ...(ehTransferencia ? { contaDestinoId: form.contaDestinoId } : {}),
      ...(ehRendimentoOuPerda ? { destino: form.destino } : {}),
      ...(mexeNaReserva && form.caixinhaId ? { caixinhaId: form.caixinhaId } : {}),
    };

    const mutacao = editing
      ? atualizar.mutateAsync({ id: editing.id, dados: payload })
      : criar.mutateAsync(payload);

    mutacao
      .then(() => {
        toast.success(editing ? "Lançamento atualizado." : "Lançamento criado.");
        setOpen(false);
      })
      // ADR-01: toda resposta de erro tem `detail` pronto para exibir — é
      // exatamente `error.message` aqui, já que `ErroApi` usa isso como
      // mensagem (ver `lib/api-client.ts`).
      .catch((e) => toast.error(e instanceof Error ? e.message : "A operação falhou."));
  }

  function salvarParcelada() {
    if (!form.descricao.trim() || !form.contaId) {
      toast.error("Informe descrição e conta válidas.");
      return;
    }
    if (form.numeroParcelas < 2 || form.numeroParcelas > 24) {
      toast.error("O número de parcelas precisa estar entre 2 e 24.");
      return;
    }

    const base = {
      descricao: form.descricao.trim(),
      contaId: form.contaId,
      ...(form.categoriaId ? { categoriaId: form.categoriaId } : {}),
      dataPrimeiraParcela: form.data,
      numeroParcelas: form.numeroParcelas,
    };

    let dados: CompraParceladaCriarDados;
    if (!form.temJuros) {
      const valorTotal = Number(form.valor.replace(",", "."));
      if (!valorTotal || valorTotal <= 0) {
        toast.error("Informe o valor total da compra.");
        return;
      }
      dados = { ...base, temJuros: false, valorTotal };
    } else if (form.modoJuros === "valor") {
      const valorParcela = Number(form.valorParcela.replace(",", "."));
      if (!valorParcela || valorParcela <= 0) {
        toast.error("Informe o valor de cada parcela.");
        return;
      }
      dados = { ...base, temJuros: true, modoJuros: "valor", valorParcela };
    } else {
      const valorTotal = Number(form.valor.replace(",", "."));
      const taxaJurosPct = Number(form.taxaJurosPct.replace(",", "."));
      if (!valorTotal || valorTotal <= 0) {
        toast.error("Informe o valor total à vista.");
        return;
      }
      if (!taxaJurosPct || taxaJurosPct <= 0) {
        toast.error("Informe a taxa de juros ao mês.");
        return;
      }
      dados = { ...base, temJuros: true, modoJuros: "percentual", valorTotal, taxaJurosPct };
    }

    criarParcelada
      .mutateAsync(dados)
      .then(() => {
        toast.success(`Compra parcelada em ${form.numeroParcelas}x criada.`);
        setOpen(false);
      })
      .catch((e) => toast.error(e instanceof Error ? e.message : "A operação falhou."));
  }

  function confirmarExclusaoCompra() {
    if (!confirmandoCompra?.compraParceladaId) return;
    excluirCompra
      .mutateAsync(confirmandoCompra.compraParceladaId)
      .then(() => {
        toast.success("Compra parcelada excluída.");
        setConfirmandoCompra(null);
      })
      .catch((e) => toast.error(e instanceof Error ? e.message : "Não foi possível excluir."));
  }

  function confirmarExclusao() {
    if (!confirmando) return;
    excluirMutacao
      .mutateAsync(confirmando.id)
      .then(() => {
        toast.success("Lançamento excluído.");
        setConfirmando(null);
      })
      // Não fecha aqui: um 422 (ex.: apagaria um "guardado" que deixaria uma
      // caixinha negativa) precisa continuar visível, não sumir atrás de um
      // diálogo já fechado.
      .catch((e) => toast.error(e instanceof Error ? e.message : "Não foi possível excluir."));
  }

  return (
    <AppShell
      title="Lançamentos"
      subtitle={month === 0 ? `Ano ${year}` : `${MONTHS[month - 1]} de ${year}`}
      actions={
        <Button
          onClick={openNew}
          disabled={carregandoContas || carregandoCategorias}
          className="gap-2"
        >
          <Plus size={16} /> Novo Lançamento
        </Button>
      }
    >
      <div className="panel p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por descrição ou categoria"
              className="bg-surface-2 pl-9"
            />
          </div>
          {/* Celular (abaixo de `sm`): os filtros vão para um painel. */}
          <PainelDeFiltros
            filtros={filtros}
            aoMudar={mudarFiltros}
            aoLimpar={() => setFiltros(FILTROS_VAZIOS)}
            categorias={categorias}
            contas={accounts}
          />
          {/* Do `sm` para cima: os filtros ficam na barra. `contents` deixa cada
              controle entrar direto na linha. */}
          <div className="hidden sm:contents">
            <CamposDeFiltros
              modo="linha"
              filtros={filtros}
              aoMudar={mudarFiltros}
              categorias={categorias}
              contas={accounts}
            />
          </div>
        </div>
      </div>

      <div className="panel mt-4 overflow-x-auto">
        <table className="w-full min-w-[960px] border-collapse text-sm">
          <thead>
            <tr className="bg-surface-2 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <th className="border-b border-border px-4 py-3 font-medium">Data</th>
              <th className="border-b border-border px-4 py-3 font-medium">Descrição</th>
              <th className="border-b border-border px-4 py-3 font-medium">Categoria</th>
              <th className="border-b border-border px-4 py-3 font-medium">Conta</th>
              <th className="border-b border-border px-4 py-3 text-right font-medium">Valor</th>
              <th className="border-b border-border px-4 py-3 font-medium">Tipo</th>
              <th className="border-b border-border px-4 py-3 font-medium">Pagamento</th>
              <th className="border-b border-border px-4 py-3 text-right font-medium">Ações</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id} className="transition-colors hover:bg-accent/40">
                <td className="border-b border-border px-4 py-3 text-muted-foreground">
                  {formatDate(t.data)}
                </td>
                <td className="border-b border-border px-4 py-3">{t.descricao}</td>
                <td className="border-b border-border px-4 py-3 text-muted-foreground">
                  {categoriaPorId(t.categoriaId)?.nome ?? "—"}
                </td>
                <td className="border-b border-border px-4 py-3 text-muted-foreground">
                  {contaPorId(t.contaId)?.nome ?? "—"}
                  {t.tipo === "transferencia" && t.contaDestinoId && (
                    <span className="text-xs"> → {contaPorId(t.contaDestinoId)?.nome}</span>
                  )}
                </td>
                <td
                  className={`border-b border-border px-4 py-3 text-right tabular-nums ${
                    t.tipo === "entrada" || t.tipo === "retirado" || t.tipo === "rendimento"
                      ? "text-income"
                      : t.tipo === "saida" || t.tipo === "perda"
                        ? "text-expense"
                        : t.tipo === "estorno"
                          ? "text-refund"
                          : ""
                  }`}
                >
                  {formatBRL(t.valor)}
                </td>
                <td className="border-b border-border px-4 py-3">
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs ${
                      t.tipo === "entrada"
                        ? "bg-income-soft text-income"
                        : t.tipo === "saida"
                          ? "bg-expense-soft text-expense"
                          : t.tipo === "estorno"
                            ? "bg-refund-soft text-refund"
                            : "bg-surface-2 text-muted-foreground"
                    }`}
                  >
                    {ROTULO_TIPO_LANCAMENTO[t.tipo]}
                  </span>
                </td>
                <td className="border-b border-border px-4 py-3 text-muted-foreground">
                  {t.formaPagamento ? ROTULO_FORMA_PAGAMENTO[t.formaPagamento] : "—"}
                </td>
                <td className="border-b border-border px-4 py-3">
                  <div className="flex justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Editar"
                      onClick={() => openEdit(t)}
                    >
                      <Pencil size={16} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Excluir"
                      onClick={() => setConfirmando(t)}
                    >
                      <Trash2 size={16} className="text-expense" />
                    </Button>
                    {t.compraParceladaId && (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Excluir compra inteira"
                        title="Excluir compra inteira (todas as parcelas)"
                        onClick={() => setConfirmandoCompra(t)}
                      >
                        <Layers size={16} className="text-expense" />
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {carregandoLancamentos && (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">
                  Carregando…
                </td>
              </tr>
            )}
            {!carregandoLancamentos && rows.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">
                  {intervalo.erro
                    ? "Corrija o valor mínimo e o máximo para ver os lançamentos."
                    : "Nenhum lançamento encontrado para os filtros selecionados."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Vale para a seleção atual (filtros e busca), não para o mês inteiro. */}
      {!intervalo.erro && (
        <p className="mt-3 text-sm text-muted-foreground">
          {resumo.quantidade === 1 ? "1 lançamento" : `${resumo.quantidade} lançamentos`} ·{" "}
          <span className="text-expense">{formatBRL(resumo.saidas)}</span> em saídas
          {resumo.entradas > 0 && (
            <>
              {" "}
              · <span className="text-income">{formatBRL(resumo.entradas)}</span> em entradas
            </>
          )}
          {resumo.estornos > 0 && (
            <>
              {" "}
              · <span className="text-refund">{formatBRL(resumo.estornos)}</span> em estornos
            </>
          )}
        </p>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="bg-card">
          <DialogHeader>
            <DialogTitle>{editing ? "Editar lançamento" : "Novo lançamento"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="date">Data</Label>
              <Input
                id="date"
                type="date"
                value={form.data}
                onChange={(e) => setForm({ ...form, data: e.target.value })}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={usarValorParcela ? "valor-parcela" : "amount"}>
                {usarValorParcela
                  ? "Valor de cada parcela (R$)"
                  : form.parcelar && form.temJuros && form.modoJuros === "percentual"
                    ? "Valor total à vista (R$)"
                    : form.parcelar
                      ? "Valor total da compra (R$)"
                      : "Valor (R$)"}
              </Label>
              {usarValorParcela ? (
                <Input
                  id="valor-parcela"
                  inputMode="decimal"
                  placeholder="0,00"
                  value={form.valorParcela}
                  onChange={(e) => setForm({ ...form, valorParcela: e.target.value })}
                />
              ) : (
                <Input
                  id="amount"
                  inputMode="decimal"
                  placeholder="0,00"
                  value={form.valor}
                  onChange={(e) => setForm({ ...form, valor: e.target.value })}
                />
              )}
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="description">Descrição</Label>
              <Input
                id="description"
                value={form.descricao}
                onChange={(e) => setForm({ ...form, descricao: e.target.value })}
                placeholder="Ex.: Supermercado do mês"
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="tp">Tipo</Label>
              <select
                id="tp"
                className={selectCls}
                value={form.tipo}
                onChange={(e) => {
                  const tipo = e.target.value as TipoLancamento;
                  // Estorno pede a categoria de propósito (é do gasto dela que o
                  // valor sai): começa sem nenhuma, em vez de herdar a primeira
                  // da lista e abater do gasto errado sem ninguém notar.
                  setForm((f) => ({
                    ...f,
                    tipo,
                    categoriaId:
                      tipo === "estorno" ? "" : f.categoriaId || (categorias[0]?.id ?? ""),
                  }));
                }}
              >
                {TIPOS.map((t) => (
                  <option key={t} value={t}>
                    {ROTULO_TIPO_LANCAMENTO[t]}
                  </option>
                ))}
              </select>
            </div>

            {ehSaida && (
              <div className="grid gap-2">
                <Label htmlFor="pagamento">Forma de pagamento</Label>
                <select
                  id="pagamento"
                  className={selectCls}
                  value={form.formaPagamento}
                  onChange={(e) =>
                    setForm({ ...form, formaPagamento: e.target.value as FormaPagamento })
                  }
                >
                  {FORMAS.map((f) => (
                    <option key={f} value={f}>
                      {ROTULO_FORMA_PAGAMENTO[f]}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {podeParcelar && (
              <div className="grid gap-4 rounded-lg border border-border p-3 sm:col-span-2">
                <label className="flex items-center justify-between text-sm">
                  Parcelar
                  <Switch
                    checked={form.parcelar}
                    onCheckedChange={(v) => setForm({ ...form, parcelar: v })}
                  />
                </label>

                {form.parcelar && (
                  <>
                    <div className="grid gap-2">
                      <Label>Número de parcelas</Label>
                      <div className="flex items-center gap-3">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          aria-label="Diminuir número de parcelas"
                          onClick={() =>
                            setForm((f) => ({
                              ...f,
                              numeroParcelas: Math.max(2, f.numeroParcelas - 1),
                            }))
                          }
                        >
                          <Minus size={16} />
                        </Button>
                        <span className="w-10 text-center tabular-nums">
                          {form.numeroParcelas}x
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          aria-label="Aumentar número de parcelas"
                          onClick={() =>
                            setForm((f) => ({
                              ...f,
                              numeroParcelas: Math.min(24, f.numeroParcelas + 1),
                            }))
                          }
                        >
                          <Plus size={16} />
                        </Button>
                      </div>
                    </div>

                    <label className="flex items-center justify-between text-sm">
                      Tem juros?
                      <Switch
                        checked={form.temJuros}
                        onCheckedChange={(v) => setForm({ ...form, temJuros: v })}
                      />
                    </label>

                    {form.temJuros && (
                      <div className="grid gap-2">
                        <Label>Como você quer informar</Label>
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            variant={form.modoJuros === "valor" ? "default" : "outline"}
                            size="sm"
                            onClick={() => setForm({ ...form, modoJuros: "valor" })}
                          >
                            Valor de cada parcela
                          </Button>
                          <Button
                            type="button"
                            variant={form.modoJuros === "percentual" ? "default" : "outline"}
                            size="sm"
                            onClick={() => setForm({ ...form, modoJuros: "percentual" })}
                          >
                            Taxa de juros
                          </Button>
                        </div>
                        {form.modoJuros === "percentual" && (
                          <div className="mt-2 grid gap-2">
                            <Label htmlFor="taxa-juros">Juros ao mês (%)</Label>
                            <Input
                              id="taxa-juros"
                              inputMode="decimal"
                              placeholder="0,00"
                              value={form.taxaJurosPct}
                              onChange={(e) => setForm({ ...form, taxaJurosPct: e.target.value })}
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            <div className="grid gap-2">
              <Label htmlFor="conta">{ehEstorno ? "Onde o estorno entra" : "Conta"}</Label>
              <select
                id="conta"
                className={selectCls}
                value={form.contaId}
                onChange={(e) => setForm({ ...form, contaId: e.target.value })}
              >
                {ehEstorno ? (
                  <>
                    <optgroup label="Contas">
                      {contasValidas
                        .filter((a) => a.tipo === "corrente")
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.nome}
                          </option>
                        ))}
                    </optgroup>
                    <optgroup label="Cartões de crédito">
                      {contasValidas
                        .filter((a) => a.tipo === "cartao_credito")
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.nome}
                          </option>
                        ))}
                    </optgroup>
                  </>
                ) : (
                  contasValidas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nome}
                    </option>
                  ))
                )}
              </select>
              {ehEstorno && contaDoForm?.tipo === "cartao_credito" && mesDaFaturaAbatida >= 1 && (
                <p className="text-xs text-muted-foreground">
                  Abate da fatura de {MONTHS[mesDaFaturaAbatida - 1]?.toLowerCase()}
                </p>
              )}
            </div>

            {ehTransferencia && (
              <div className="grid gap-2">
                <Label htmlFor="conta-destino">Conta de destino</Label>
                <select
                  id="conta-destino"
                  className={selectCls}
                  value={form.contaDestinoId}
                  onChange={(e) => setForm({ ...form, contaDestinoId: e.target.value })}
                >
                  <option value="">Selecione</option>
                  {accounts
                    .filter((a) => a.id !== form.contaId)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nome}
                      </option>
                    ))}
                </select>
              </div>
            )}

            {ehRendimentoOuPerda && (
              <div className="grid gap-2">
                <Label htmlFor="destino">Destino</Label>
                <select
                  id="destino"
                  className={selectCls}
                  value={form.destino}
                  onChange={(e) =>
                    setForm({ ...form, destino: e.target.value as DestinoRendimento })
                  }
                >
                  <option value="conta">Conta</option>
                  <option value="guardado">Guardado</option>
                </select>
              </div>
            )}

            {mexeNaReserva && caixinhasDaConta.length > 0 && (
              <div className="grid gap-2 sm:col-span-2">
                <Label htmlFor="caixinha">Caixinha (obrigatória nesta conta)</Label>
                <select
                  id="caixinha"
                  className={selectCls}
                  value={form.caixinhaId}
                  onChange={(e) => setForm({ ...form, caixinhaId: e.target.value })}
                >
                  <option value="">Selecione</option>
                  {caixinhasDaConta.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome} ({formatBRL(c.saldo)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {(ehSaida || ehEstorno) && (
              <div className="grid gap-2 sm:col-span-2">
                <Label htmlFor="cat">Categoria</Label>
                <select
                  id="cat"
                  className={selectCls}
                  value={form.categoriaId}
                  onChange={(e) => setForm({ ...form, categoriaId: e.target.value })}
                >
                  {ehEstorno && <option value="">Selecione</option>}
                  {categorias.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
                {ehEstorno && (
                  <p className="text-xs text-muted-foreground">
                    O valor sai do gasto desta categoria.
                  </p>
                )}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button
              onClick={save}
              disabled={criar.isPending || atualizar.isPending || criarParcelada.isPending}
            >
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmarExclusao
        aberto={confirmando !== null}
        aoFechar={() => setConfirmando(null)}
        titulo="Excluir lançamento?"
        confirmando={excluirMutacao.isPending}
        aoConfirmar={confirmarExclusao}
      >
        {confirmando && (
          <>
            <p>
              <strong>{confirmando.descricao}</strong> — {formatBRL(confirmando.valor)} em{" "}
              {formatDate(confirmando.data)}.
            </p>
            <p>Esta ação não pode ser desfeita.</p>
          </>
        )}
      </ConfirmarExclusao>

      <ConfirmarExclusao
        aberto={confirmandoCompra !== null}
        aoFechar={() => setConfirmandoCompra(null)}
        titulo="Excluir compra parcelada inteira?"
        confirmando={excluirCompra.isPending}
        aoConfirmar={confirmarExclusaoCompra}
      >
        {confirmandoCompra && (
          <>
            <p>
              <strong>{confirmandoCompra.descricao}</strong>
            </p>
            <p>
              Isso remove todas as parcelas desta compra, não só esta — use quando a compra inteira
              foi desfeita ou quitada antecipadamente. Esta ação não pode ser desfeita. Para
              corrigir só uma parcela, use a exclusão individual.
            </p>
          </>
        )}
      </ConfirmarExclusao>
    </AppShell>
  );
}
