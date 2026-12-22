import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  ComposedChart,
} from "recharts";
import { ArrowDownRight, ArrowUpRight, PiggyBank, Wallet } from "lucide-react";
import { AlertasVencimento } from "@/components/finance/AlertasVencimento";
import { AppShell } from "@/components/finance/AppShell";
import { CartaoFaturaCard } from "@/components/finance/CartaoFaturaCard";
import { CalendarioVencimentos } from "@/components/finance/CalendarioVencimentos";
import { KpiCard } from "@/components/finance/KpiCard";
import { usePeriod } from "@/components/finance/period-context";
import { useCategorias } from "@/hooks/useCategorias";
import { useContas } from "@/hooks/useContas";
import { useLancamentos } from "@/hooks/useLancamentos";
import { useResumo } from "@/hooks/useResumo";
import type { GastoCategoria } from "@/lib/api-client";
import {
  MONTHS,
  MONTHS_ABREVIADOS,
  apresentacaoDoValor,
  formatBRL,
  formatDate,
  mesAtual,
  type Conta,
} from "@/lib/finance-data";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Dashboard | Planejamento Financeiro" },
      {
        name: "description",
        content: "Visão geral de saldo, entradas, saídas e taxa de poupança do mês.",
      },
      { property: "og:title", content: "Dashboard | Planejamento Financeiro" },
      {
        property: "og:description",
        content: "Acompanhe KPIs, contas, calendário e distribuição de gastos por categoria.",
      },
    ],
  }),
  component: Dashboard,
});

const DONUT_COLORS = [
  "var(--chart-1)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-2)",
  "var(--primary)",
];

/** `GET /contas` não traz saldo — junta com `por_conta`/`por_cartao` do resumo (Fase 6b). */
function comSaldo(conta: Conta, porConta: { contaId: string; saldo: number }[]): Conta {
  const achou = porConta.find((c) => c.contaId === conta.id);
  return achou ? { ...conta, saldo: achou.saldo } : conta;
}

/** Soma `gastos_por_categoria` de vários meses num só array — usado quando "Ano inteiro" está selecionado. */
function somarCategorias(listas: GastoCategoria[][]): GastoCategoria[] {
  const totais = new Map<string, number>();
  for (const lista of listas) {
    for (const g of lista) totais.set(g.categoria, (totais.get(g.categoria) ?? 0) + g.total);
  }
  const somaGeral = [...totais.values()].reduce((a, v) => a + v, 0) || 1;
  return [...totais.entries()]
    .map(([categoria, total]) => ({ categoria, total, percentual: (total / somaGeral) * 100 }))
    .sort((a, b) => b.total - a.total);
}

function Dashboard() {
  const { month, year } = usePeriod();

  const { data: resumo } = useResumo(year);
  const { data: contas = [] } = useContas();
  const { data: categorias = [] } = useCategorias();
  const { data: recentes = [] } = useLancamentos(year, month !== 0 ? { mes: month } : undefined);

  const mesResumo = month !== 0 ? resumo?.meses[month - 1] : undefined;

  const income = month !== 0 ? (mesResumo?.entradas ?? 0) : (resumo?.totalEntradas ?? 0);
  const expense = month !== 0 ? (mesResumo?.saidas ?? 0) : (resumo?.totalSaidas ?? 0);
  // `expense` já é líquido de estornos (ADR-21); a tela diz quanto foi descontado.
  const refunds = month !== 0 ? (mesResumo?.estornos ?? 0) : (resumo?.totalEstornos ?? 0);
  const savingRate = income > 0 ? ((income - expense) / income) * 100 : 0;

  // "Saldo Total" é o saldo real de fechamento — já exclui o que foi gasto
  // no crédito e ainda não foi pago (o "saldo inteligente" do backend), não
  // uma soma ingênua de lançamentos.
  const totalBalance = resumo?.saldoFinal ?? 0;

  const monthly = (resumo?.meses ?? [])
    .map((m) => ({
      mesNumero: m.mes,
      mes: MONTHS_ABREVIADOS[m.mes - 1] ?? String(m.mes),
      Entradas: m.entradas,
      Saídas: m.saidas,
      Saldo: m.saldo,
    }))
    .filter((m) => m.Entradas > 0 || m["Saídas"] > 0);

  const byCategory: { name: string; value: number }[] =
    month !== 0
      ? (mesResumo?.gastosPorCategoria ?? []).map((g) => ({ name: g.categoria, value: g.total }))
      : somarCategorias((resumo?.meses ?? []).map((m) => m.gastosPorCategoria)).map((g) => ({
          name: g.categoria,
          value: g.total,
        }));

  // Fatia de pizza não pode ser negativa. Categoria com mais estorno que gasto
  // (valor negativo, ADR-21) fica fora do gráfico, mas continua na lista ao lado,
  // com o sinal.
  const categoriasNoGrafico = byCategory.filter((c) => c.value > 0);

  const contasComSaldo = contas.map((c) => comSaldo(c, resumo?.porConta ?? []));
  // A fatura de cada cartão vem de `useFatura` (dentro de `CartaoFaturaCard`),
  // não do resumo: o resumo anual mostra o saldo de dezembro, com as parcelas
  // do ano inteiro somadas.
  const cartoes = contas.filter((c) => c.tipo === "cartao_credito");
  const mesDaFatura = month === 0 ? mesAtual() : month;

  const recent = [...recentes].sort((a, b) => b.data.localeCompare(a.data)).slice(0, 6);

  const mesCalendario = month === 0 ? null : month;

  return (
    <AppShell
      title="Dashboard"
      subtitle={month === 0 ? `Visão do ano ${year}` : `${MONTHS[month - 1]} de ${year}`}
      actions={
        month !== 0 ? (
          <Button asChild size="sm" className="gap-2">
            <Link to="/mes/$ano/$mes" params={{ ano: String(year), mes: String(month) }}>
              Ver detalhes de {MONTHS[month - 1]}
            </Link>
          </Button>
        ) : undefined
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Saldo Total"
          value={formatBRL(totalBalance)}
          hint={`Acumulado em ${year}`}
          icon={Wallet}
        />
        {/* ADR-07: linkam pra Lançamentos já filtrado por tipo — o mês não
            entra na URL, vem de graça pelo mesmo usePeriod() das duas telas. */}
        <Link to="/lancamentos" search={{ tipo: "entrada" }} className="block">
          <KpiCard
            label="Entradas do Período"
            value={formatBRL(income)}
            hint="Vindo do resumo do backend"
            icon={ArrowUpRight}
            tone="income"
            className="cursor-pointer transition-colors hover:border-primary/40"
          />
        </Link>
        <Link to="/lancamentos" search={{ tipo: "saida" }} className="block">
          <KpiCard
            label="Saídas do Período"
            value={formatBRL(expense)}
            hint={
              refunds > 0
                ? `já descontados ${formatBRL(refunds)} de estornos`
                : "Vindo do resumo do backend"
            }
            icon={ArrowDownRight}
            tone="expense"
            className="cursor-pointer transition-colors hover:border-primary/40"
          />
        </Link>
        <KpiCard
          label="Taxa de Poupança"
          value={`${savingRate.toFixed(1)}%`}
          hint={savingRate >= 20 ? "Acima da meta de 20%" : "Abaixo da meta de 20%"}
          icon={PiggyBank}
          tone={savingRate >= 20 ? "income" : "expense"}
        />
      </div>

      {/* Saldo inteligente: fatura em aberto (dívida) nunca soma com saldo
          disponível — cada card mostra só a métrica certa para o tipo da
          conta, com a cor de despesa/receita reforçando a diferença. */}
      <section className="panel mt-6 p-5">
        <header className="mb-4">
          <h2 className="text-base font-semibold">Contas</h2>
          <p className="text-xs text-muted-foreground">
            Saldo disponível nas contas correntes; fatura em aberto nos cartões — nunca somados.
          </p>
        </header>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {contasComSaldo
            .filter((c) => c.tipo === "corrente")
            .map((conta) => (
              <div key={conta.id} className="rounded-xl border border-border bg-surface-2 p-4">
                <div className="flex items-center gap-2">
                  <span
                    className="flex size-8 items-center justify-center rounded-lg"
                    style={{ backgroundColor: `${conta.cor}26`, color: conta.cor }}
                  >
                    <Wallet size={15} />
                  </span>
                  <p className="truncate text-sm font-medium">{conta.nome}</p>
                </div>
                <p className="mt-3 text-xl font-semibold tabular-nums text-income">
                  {formatBRL(conta.saldo ?? 0)}
                </p>
                <p className="text-xs text-muted-foreground">saldo disponível</p>
              </div>
            ))}
          {cartoes.map((conta) => (
            <CartaoFaturaCard
              key={conta.id}
              cartao={conta}
              ano={year}
              mes={mesDaFatura}
              contas={contas}
            />
          ))}
        </div>
      </section>

      <div className="mt-6 grid gap-4 xl:grid-cols-3">
        <section className="panel p-5 xl:col-span-2">
          <header className="mb-4">
            <h2 className="text-base font-semibold">Entradas vs Saídas</h2>
            <p className="text-xs text-muted-foreground">Evolução mensal em {year}</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {monthly.map((m) => (
                <Link
                  key={m.mes}
                  to="/mes/$ano/$mes"
                  params={{ ano: String(year), mes: String(m.mesNumero) }}
                  className="rounded-full border border-border bg-surface-2 px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                >
                  {m.mes}
                </Link>
              ))}
            </div>
          </header>
          <div className="h-[320px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={monthly}>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis dataKey="mes" stroke="var(--muted-foreground)" fontSize={12} />
                <YAxis
                  stroke="var(--muted-foreground)"
                  fontSize={12}
                  tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`}
                />
                <Tooltip
                  contentStyle={{
                    background: "var(--popover)",
                    border: "1px solid var(--border)",
                    borderRadius: 12,
                    color: "var(--popover-foreground)",
                  }}
                  formatter={(v: number) => formatBRL(v)}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Entradas" fill="var(--income)" radius={[6, 6, 0, 0]} barSize={18} />
                <Bar dataKey="Saídas" fill="var(--expense)" radius={[6, 6, 0, 0]} barSize={18} />
                <Line
                  type="monotone"
                  dataKey="Saldo"
                  stroke="var(--primary)"
                  strokeWidth={2.5}
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="panel p-5">
          <header className="mb-4">
            <h2 className="text-base font-semibold">Saídas por Categoria</h2>
            <p className="text-xs text-muted-foreground">Distribuição do período</p>
          </header>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={categoriasNoGrafico}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={62}
                  outerRadius={94}
                  paddingAngle={3}
                  stroke="none"
                >
                  {categoriasNoGrafico.map((entry, i) => (
                    <Cell
                      key={entry.name}
                      fill={
                        categorias.find((c) => c.nome === entry.name)?.cor ??
                        DONUT_COLORS[i % DONUT_COLORS.length]
                      }
                    />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    background: "var(--popover)",
                    border: "1px solid var(--border)",
                    borderRadius: 12,
                    color: "var(--popover-foreground)",
                  }}
                  formatter={(v: number) => formatBRL(v)}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="mt-3 space-y-2">
            {byCategory.slice(0, 5).map((c, i) => (
              <li key={c.name} className="flex items-center gap-2 text-sm">
                <span
                  className="size-2.5 rounded-full"
                  style={{
                    background:
                      categorias.find((cat) => cat.nome === c.name)?.cor ??
                      DONUT_COLORS[i % DONUT_COLORS.length],
                  }}
                />
                <span className="text-muted-foreground">{c.name}</span>
                <span className="ml-auto tabular-nums">{formatBRL(c.value)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-3">
        <section className="panel p-5 xl:col-span-2">
          <h2 className="mb-4 text-base font-semibold">Lançamentos recentes</h2>
          <ul className="divide-y divide-border">
            {recent.map((t) => {
              const categoria = categorias.find((c) => c.id === t.categoriaId);
              return (
                <li key={t.id} className="flex items-center gap-3 py-3 text-sm">
                  <span className="w-20 shrink-0 text-muted-foreground">{formatDate(t.data)}</span>
                  <span className="min-w-0 flex-1 truncate">{t.descricao}</span>
                  <span className="hidden text-muted-foreground sm:block">
                    {categoria?.nome ?? "—"}
                  </span>
                  <span
                    className={`w-32 text-right tabular-nums ${apresentacaoDoValor(t.tipo).classe}`}
                  >
                    {apresentacaoDoValor(t.tipo).sinal} {formatBRL(t.valor)}
                  </span>
                </li>
              );
            })}
            {recent.length === 0 && (
              <li className="py-6 text-center text-sm text-muted-foreground">
                Nenhum lançamento neste período.
              </li>
            )}
          </ul>
        </section>

        <div className="space-y-4">
          <AlertasVencimento />
          <section className="panel p-5">
            <h2 className="mb-4 text-base font-semibold">Calendário de Vencimentos</h2>
            {mesCalendario ? (
              <CalendarioVencimentos year={year} month={mesCalendario} />
            ) : (
              <p className="text-sm text-muted-foreground">
                Escolha um mês específico no filtro do cabeçalho para ver o calendário.
              </p>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
