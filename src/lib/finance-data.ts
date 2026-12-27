/**
 * Tipos e utilitários do domínio financeiro.
 *
 * Nomenclatura em português (valor, tipo, contaId, categoriaId,
 * formaPagamento, diaVencimento...) de propósito: é o mesmo vocabulário do
 * contrato da API real (ver docs/CONTRATO-API.md do backend) — a tradução
 * snake_case ↔ camelCase e Decimal-string ↔ number fica isolada em
 * src/lib/api-client.ts.
 */

export type TipoLancamento =
  | "entrada"
  | "saida"
  | "guardado"
  | "retirado"
  | "rendimento"
  | "perda"
  | "transferencia"
  // Move dinheiro entre duas caixinhas da mesma conta (ADR-10). Nunca criado
  // pelo modal de lançamento — só por `useTransferirCaixinha` — mas aparece
  // na lista de lançamentos como qualquer outro, por isso entra no tipo.
  | "transferencia_caixinha"
  // Dinheiro que voltou de uma compra (ADR-21): abate dos gastos e NAO conta como
  // entrada. Vale em conta corrente (o saldo sobe) e em cartao (a fatura cai).
  | "estorno";

export type FormaPagamento = "credito" | "debito" | "pix" | "dinheiro";

/** Só relevante para `tipo` "rendimento"/"perda": onde o ganho/perda é aplicado. */
export type DestinoRendimento = "conta" | "guardado";

export type TipoConta = "corrente" | "cartao_credito";

export type Importancia = "alta" | "media" | "baixa";

export interface Categoria {
  id: string;
  nome: string;
  cor: string;
  ativa: boolean;
  /** Quanto se pretende gastar por mês (ADR-11) — ausente = sem orçamento. */
  limiteMensal?: number;
}

export interface Conta {
  id: string;
  nome: string;
  cor: string;
  tipo: TipoConta;
  /**
   * 1–31; só quando tipo === "cartao_credito". É o dia que vale **hoje**: os
   * dias têm histórico (ADR-23). Para o vencimento da fatura de outro mês, use
   * `Fatura.diaVencimento`.
   */
  diaVencimentoFatura?: number;
  /** Só cartão, opcional: o dia de fechamento que vale **hoje**. */
  diaFechamentoFatura: number | null;
  /** Só cartão: a conta corrente de onde a fatura sai por padrão. */
  contaPagamentoPadraoId?: string;
  /**
   * Só para conta corrente. `GET /contas` não devolve saldo — o número real vem
   * de `GET /anos/{ano}/resumo` (`por_conta`), casado por `id`. Ausente numa
   * `Conta` "crua" (recém-listada); presente depois do join feito em
   * `ContasSection`/Dashboard.
   *
   * **Cartão de crédito não tem saldo aqui:** a fatura vem de
   * `GET …/fatura/{mes}` (`useFatura`). O `por_cartao` do resumo é o fechamento
   * de dezembro, com as parcelas do ano todo — não é a fatura do mês.
   */
  saldo?: number;
}

export interface Lancamento {
  id: string;
  data: string; // ISO yyyy-mm-dd
  descricao: string;
  valor: number;
  tipo: TipoLancamento;
  contaId: string;
  /** Só quando tipo === "saida". */
  categoriaId?: string;
  /** Só quando tipo === "saida". */
  formaPagamento?: FormaPagamento;
  /** Só quando tipo === "transferencia". */
  contaDestinoId?: string;
  /** Só quando tipo === "rendimento" ou "perda". */
  destino?: DestinoRendimento;
  /**
   * Caixinha da reserva envolvida (ADR-10) — destino em "guardado", origem
   * em "retirado", ou em "rendimento"/"perda" com destino "guardado".
   * Obrigatória quando a conta já tem alguma caixinha ativa (o backend
   * recusa "guardado"/"retirado" solto nesse caso).
   */
  caixinhaId?: string;
  /** Só quando tipo === "transferencia_caixinha" — a caixinha de destino. */
  caixinhaDestinoId?: string;
  /**
   * Preenchidos só quando este lançamento é parcela de uma compra (ADR-14).
   * `numeroParcela` é só o número desta parcela — o total (N) não vem
   * embutido aqui, só na resposta de criar a compra; a descrição já traz
   * "(n/N)" no texto, montado pelo backend.
   */
  compraParceladaId?: string;
  numeroParcela?: number;
}

export interface Caixinha {
  id: string;
  contaId: string;
  nome: string;
  /** Aponta pra uma MetaPoupanca ativa (ADR-06) — opcional. */
  metaId?: string;
  /** Sempre calculado pelo backend — nunca resomar lançamentos aqui. */
  saldo: number;
  criadaEm: string;
  ativa: boolean;
}

export interface GastoFixo {
  id: string;
  descricao: string;
  valor: number;
  diaVencimento: number;
  contaId: string;
  categoriaId?: string;
  formaPagamento?: FormaPagamento;
  ativo: boolean;
  /** Situação por mês (1–12) do ano corrente — chave ausente = pendente. */
  situacoes: Record<number, "pago" | "pendente">;
}

export interface Desejo {
  id: string;
  desejo: string;
  valor: number;
  importancia: Importancia;
  somar: boolean;
  comprado: boolean;
}

export const MONTHS = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

// Só para o eixo X do gráfico do Dashboard: 12 rótulos por extenso se
// sobrepõem no celular.
export const MONTHS_ABREVIADOS = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
];

export const formatBRL = (value: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);

export const formatDate = (iso: string) => {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
};

/**
 * Data de hoje em `YYYY-MM-DD`, no fuso **local** do navegador — não usar
 * `new Date().toISOString()` para isso: `toISOString()` sempre converte pra
 * UTC, então pra quem está a oeste de Greenwich (Brasil incluso) o resultado
 * já é "amanhã" nas últimas horas do dia local (ex.: 21h–meia-noite no
 * horário de Brasília, UTC-3). Um lançamento lançado à noite acabava sendo
 * gravado com a data errada, o que descasa com o "hoje" que o backend usa
 * (`date.today()`, fuso do servidor) para calcular totais do mês corrente.
 */
export const hojeLocal = (): string => {
  const d = new Date();
  const ano = d.getFullYear();
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
};

// Antes era uma constante escrita na mão (`2026`) — funcionava só por
// coincidência e travaria o seletor de ano (AppShell) em janeiro do ano
// seguinte, quando o ano corrente deixasse de aparecer nas opções.
export const ANO_ATUAL = new Date().getFullYear();

/**
 * Mês atual (1–12). `getMonth()` é 0-indexado (setembro = 8), por isso o +1.
 * Função, não constante, de propósito: ao contrário do ano, o mês muda com a
 * aba aberta e precisa ser lido na hora de usar.
 */
export const mesAtual = (): number => new Date().getMonth() + 1;

export const ROTULO_TIPO_LANCAMENTO: Record<TipoLancamento, string> = {
  entrada: "Entrada",
  saida: "Saída",
  guardado: "Guardado",
  retirado: "Retirado",
  rendimento: "Rendimento",
  perda: "Perda",
  transferencia: "Transferência",
  transferencia_caixinha: "Transferência entre caixinhas",
  estorno: "Estorno",
};

export const ROTULO_FORMA_PAGAMENTO: Record<FormaPagamento, string> = {
  credito: "Crédito",
  debito: "Débito",
  pix: "Pix",
  dinheiro: "Dinheiro",
};

/**
 * Opções do filtro "Forma de pagamento" da lista de lançamentos (seção 23 da
 * spec): as quatro formas, mais `nao_informado` — a saída cuja forma está em
 * branco (chega assim de extrato importado). É um filtro, **não** uma forma
 * que se possa gravar, por isso fica fora de `FormaPagamento`. E fica separado
 * de "Débito" (decisão da Kamilly), mesmo que o saldo trate o branco como débito.
 */
export type FormaPagamentoFiltro = FormaPagamento | "nao_informado";

/** Na ordem em que aparecem no seletor (depois de "Todas"). */
export const OPCOES_FORMA_PAGAMENTO_FILTRO: FormaPagamentoFiltro[] = [
  "pix",
  "credito",
  "debito",
  "dinheiro",
  "nao_informado",
];

export const ROTULO_FORMA_PAGAMENTO_FILTRO: Record<FormaPagamentoFiltro, string> = {
  ...ROTULO_FORMA_PAGAMENTO,
  nao_informado: "Não informado",
};

/**
 * Cor e sinal do valor nas listas simples (Dashboard e detalhe do mês), onde só
 * entrada, saída e estorno ganham destaque. Estorno tem cor própria (ADR-21):
 * é dinheiro que volta, mas não é entrada — não pode parecer nenhuma das duas.
 */
export function apresentacaoDoValor(tipo: TipoLancamento): { classe: string; sinal: string } {
  if (tipo === "entrada") return { classe: "text-income", sinal: "+" };
  if (tipo === "saida") return { classe: "text-expense", sinal: "−" };
  if (tipo === "estorno") return { classe: "text-refund", sinal: "+" };
  return { classe: "", sinal: "" };
}
