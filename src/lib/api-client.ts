/**
 * Cliente HTTP da API real (Fases 1 e 2 do PLANO-FRONTEND.md).
 *
 * Duas traduções acontecem só aqui, na borda — nenhum hook nem componente
 * lida com o formato "de fio":
 *
 * 1. **snake_case → camelCase.** Os tipos que o resto do app usa
 *    (`Lancamento`, `Conta`, `Categoria`, `GastoFixo`, `Desejo`, em
 *    `lib/finance-data.ts`) já existiam antes desta integração, criados
 *    para o mock — mantê-los é o que faz as sete telas escritas na Etapa A
 *    continuarem funcionando trocando só a origem do dado (Context mock →
 *    hook de React Query), sem reescrever cada tela.
 * 2. **Decimal-string → number.** A API manda valor monetário como string
 *    (`"1234.56"`), de propósito — evita erro de arredondamento de ponto
 *    flutuante em cálculos financeiros (ver ADR-01). Convertida para
 *    `number` aqui, na borda, é uma simplificação consciente: o app nunca
 *    re-soma uma lista grande de lançamentos crus no cliente para chegar a
 *    um total autoritativo — todo KPI/agregado usa os totais que
 *    `GET /anos/{ano}/resumo` já manda prontos do servidor (Fases 5/6). O
 *    único lugar que ainda soma no cliente é o rótulo de conveniência
 *    "Saldo filtrado" da tela de Lançamentos, sobre um subconjunto
 *    filtrado e pequeno — risco de precisão desprezível, e já era assim
 *    contra o mock.
 */

import type {
  Caixinha,
  Categoria,
  Conta,
  Desejo,
  DestinoRendimento,
  FormaPagamento,
  FormaPagamentoFiltro,
  GastoFixo,
  Importancia,
  Lancamento,
  TipoConta,
  TipoLancamento,
} from "./finance-data";
import { sessao } from "./sessao";

const BASE = import.meta.env["VITE_API_URL"] ?? "http://localhost:8000";

/** Erro com a mensagem que o backend já manda pronta para exibir (ADR-01). */
export class ErroApi extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly campos?: { campo: string; mensagem: string }[],
  ) {
    super(message);
    this.name = "ErroApi";
  }
}

/** Opções de `requisitar` que não são parte do `fetch`. */
interface OpcoesRequisicao {
  /**
   * Um 401 aqui significa "credencial errada", não "sessão expirada" — não
   * desloga. Só `DELETE /auth/eu`, que pede a senha de novo (ADR-15): senha
   * errada responde 401, e deslogar a pessoa por isso seria o oposto de
   * ajudar.
   */
  tratar401ComoErro?: boolean;
}

async function requisitar<T>(
  caminho: string,
  init?: RequestInit,
  opcoes?: OpcoesRequisicao,
): Promise<T> {
  const token = sessao.ler();
  // Upload de arquivo (importação de extrato, ADR-08): `FormData` precisa
  // que o navegador defina o `Content-Type` sozinho (com o boundary do
  // multipart) — forçar "application/json" aqui quebraria o envio.
  const ehFormData = init?.body instanceof FormData;
  const resposta = await fetch(`${BASE}${caminho}`, {
    ...init,
    headers: {
      ...(ehFormData ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  });

  // 401 em qualquer chamada desloga na hora — sem refresh token (ADR-03).
  // Centralizado aqui, não em cada hook: é o "interceptor" que o ADR-03 pede.
  if (resposta.status === 401 && !caminho.startsWith("/auth/login") && !opcoes?.tratar401ComoErro) {
    sessao.expirou();
    throw new ErroApi("Sessão expirada. Entre novamente.", 401);
  }

  if (!resposta.ok) {
    // Depois do ADR-01, toda resposta de erro tem `{ detail, campos? }` —
    // não há mais três formatos diferentes para tratar aqui.
    let detail = `Erro ${resposta.status}`;
    let campos: { campo: string; mensagem: string }[] | undefined;
    try {
      const corpo = await resposta.json();
      if (typeof corpo.detail === "string") detail = corpo.detail;
      campos = corpo.campos;
    } catch {
      // Resposta sem corpo JSON (ex.: 204 de um endpoint que não devia ter
      // dado erro, ou falha de rede antes de chegar ao servidor).
    }
    throw new ErroApi(detail, resposta.status, campos);
  }

  return resposta.status === 204 ? (undefined as T) : resposta.json();
}

const n = (v: string) => Number(v);
const s = (v: number) => String(v);

// --------------------------------------------------------------------------- //
// Autenticação
// --------------------------------------------------------------------------- //

interface TokenOut {
  token: string;
  email: string;
}
export type PapelEspaco = "dono" | "membro";

interface EspacoDoUsuarioOut {
  id: number;
  nome: string;
  papel: PapelEspaco;
}

interface UsuarioOut {
  id: number;
  email: string;
  // `null` = nunca preencheu; a tela cai no e-mail nesse caso (ADR-06).
  nome: string | null;
  alertas_email_ativo: boolean;
  // Se a tela mostra "Orçamentos por categoria" (ADR-11) — nasce `true`.
  mostrar_orcamento_categoria: boolean;
  // `null` = a pessoa não está vendo espaço nenhum (ADR-15) — por exemplo,
  // depois de ser removida do que estava aberto. A spec declara `number`; na
  // prática pode ser nulo (ver CONTRATO-API.md do backend).
  espaco_atual_id: number | null;
  espacos: EspacoDoUsuarioOut[];
}

export interface EspacoDoUsuario {
  id: string;
  nome: string;
  papel: PapelEspaco;
}

export interface Usuario {
  id: string;
  email: string;
  nome: string | null;
  alertasEmailAtivo: boolean;
  mostrarOrcamentoCategoria: boolean;
  /**
   * Qual espaço esta sessão está vendo. **`null` não é "sem dados"**: com ele,
   * toda listagem de dado financeiro volta vazia e as rotas por ano
   * respondem 404 — idêntico, na resposta, a "não cadastrou nada ainda", e
   * com o significado oposto. A tela precisa pedir para escolher um espaço
   * (ver `PortaoDeEspaco` em `__root.tsx`), nunca mostrar o app vazio.
   */
  espacoAtualId: string | null;
  espacos: EspacoDoUsuario[];
}

function paraUsuario(out: UsuarioOut): Usuario {
  return {
    id: String(out.id),
    email: out.email,
    nome: out.nome,
    alertasEmailAtivo: out.alertas_email_ativo,
    mostrarOrcamentoCategoria: out.mostrar_orcamento_categoria,
    espacoAtualId: out.espaco_atual_id != null ? String(out.espaco_atual_id) : null,
    espacos: out.espacos.map((e) => ({ id: String(e.id), nome: e.nome, papel: e.papel })),
  };
}

// --------------------------------------------------------------------------- //
// Espaços financeiros (ADR-15) — o filtro por espaço é automático no backend:
// nenhuma tela de dado financeiro manda `espaco_id` em lugar nenhum. Só estas
// rotas falam de espaço explicitamente.
// --------------------------------------------------------------------------- //

interface MembroEspacoOut {
  usuario_id: number;
  email: string;
  nome: string | null;
  papel: PapelEspaco;
  entrou_em: string;
}

export interface MembroEspaco {
  usuarioId: string;
  email: string;
  nome: string | null;
  papel: PapelEspaco;
  entrouEm: string;
}

function paraMembroEspaco(out: MembroEspacoOut): MembroEspaco {
  return {
    usuarioId: String(out.usuario_id),
    email: out.email,
    nome: out.nome,
    papel: out.papel,
    entrouEm: out.entrou_em,
  };
}

// --------------------------------------------------------------------------- //
// Categoria
// --------------------------------------------------------------------------- //

interface CategoriaOut {
  id: number;
  nome: string;
  cor: string;
  ativa: boolean;
  // Quanto se pretende gastar por mês nesta categoria (ADR-11) — `null` =
  // categoria sem orçamento, o normal. Sempre recorrente (mesmo valor todo
  // mês nesta versão).
  limite_mensal: string | null;
}

function paraCategoria(out: CategoriaOut): Categoria {
  return {
    id: String(out.id),
    nome: out.nome,
    cor: out.cor,
    ativa: out.ativa,
    ...(out.limite_mensal != null ? { limiteMensal: n(out.limite_mensal) } : {}),
  };
}

// --------------------------------------------------------------------------- //
// Conta — metadados só; saldo/fatura vêm do resumo (ver hooks, Fase 6b)
// --------------------------------------------------------------------------- //

interface ContaOut {
  id: number;
  nome: string;
  cor: string;
  ordem: number;
  ativa: boolean;
  tipo: TipoConta;
  dia_vencimento_fatura: number | null;
  dia_fechamento_fatura: number | null;
  conta_pagamento_padrao_id: number | null;
}

function paraConta(out: ContaOut): Conta {
  return {
    id: String(out.id),
    nome: out.nome,
    cor: out.cor,
    tipo: out.tipo,
    ...(out.dia_vencimento_fatura != null
      ? { diaVencimentoFatura: out.dia_vencimento_fatura }
      : {}),
    diaFechamentoFatura: out.dia_fechamento_fatura ?? null,
    ...(out.conta_pagamento_padrao_id != null
      ? { contaPagamentoPadraoId: String(out.conta_pagamento_padrao_id) }
      : {}),
  };
}

export interface ContaAtualizarDados {
  nome?: string;
  cor?: string;
  tipo?: TipoConta;
  diaVencimentoFatura?: number | null;
  /** `null` tira o fechamento; ausente não mexe. */
  diaFechamentoFatura?: number | null;
  /** "AAAA-MM": a partir de qual fatura os dias valem. Ausente = o cartão inteiro. */
  vigenteDesde?: string;
}

/** Uma linha do histórico dos dias. A primeira (`id: null`) é a base e não se apaga. */
export interface CicloFatura {
  id: string | null;
  /** "AAAA-MM"; `null` = desde o início. */
  vigenteDesde: string | null;
  diaVencimento: number | null;
  diaFechamento: number | null;
}

interface CicloFaturaOut {
  id: number | null;
  vigente_desde: string | null;
  dia_vencimento: number | null;
  dia_fechamento: number | null;
}

function paraCicloFatura(out: CicloFaturaOut): CicloFatura {
  return {
    id: out.id != null ? String(out.id) : null,
    vigenteDesde: out.vigente_desde,
    diaVencimento: out.dia_vencimento,
    diaFechamento: out.dia_fechamento,
  };
}

// --------------------------------------------------------------------------- //
// Lançamento
// --------------------------------------------------------------------------- //

interface LancamentoOut {
  id: number;
  ano_id: number;
  mes: number;
  data: string;
  valor: string;
  tipo: TipoLancamento;
  conta_id: number;
  conta_destino_id: number | null;
  destino: DestinoRendimento | null;
  categoria_id: number | null;
  forma_pagamento: FormaPagamento | null;
  // Caixinha da reserva envolvida (ADR-10) — destino em "guardado", origem
  // em "retirado"/"transferencia_caixinha".
  caixinha_id: number | null;
  caixinha_destino_id: number | null;
  // Preenchidos só quando o lançamento é parcela de uma compra (ADR-14). A
  // API não embute o total de parcelas aqui — só o número desta parcela.
  // `descricao` já vem com "(n/N)" no texto (o backend monta assim na
  // criação), então a tela mostra isso direto, sem badge calculado à parte.
  compra_parcelada_id: number | null;
  numero_parcela: number | null;
  descricao: string;
  fitid: string | null;
}

function paraLancamento(out: LancamentoOut): Lancamento {
  return {
    id: String(out.id),
    data: out.data,
    descricao: out.descricao,
    valor: n(out.valor),
    tipo: out.tipo,
    contaId: String(out.conta_id),
    ...(out.categoria_id != null ? { categoriaId: String(out.categoria_id) } : {}),
    ...(out.forma_pagamento ? { formaPagamento: out.forma_pagamento } : {}),
    ...(out.conta_destino_id != null ? { contaDestinoId: String(out.conta_destino_id) } : {}),
    ...(out.destino ? { destino: out.destino } : {}),
    ...(out.caixinha_id != null ? { caixinhaId: String(out.caixinha_id) } : {}),
    ...(out.caixinha_destino_id != null
      ? { caixinhaDestinoId: String(out.caixinha_destino_id) }
      : {}),
    ...(out.compra_parcelada_id != null
      ? { compraParceladaId: String(out.compra_parcelada_id) }
      : {}),
    ...(out.numero_parcela != null ? { numeroParcela: out.numero_parcela } : {}),
  };
}

/** Corpo de criação/edição — o inverso de `paraLancamento`, só os campos que a API aceita. */
function paraLancamentoCriar(l: Omit<Lancamento, "id">) {
  return {
    data: l.data,
    valor: s(l.valor),
    tipo: l.tipo,
    conta_id: Number(l.contaId),
    ...(l.contaDestinoId ? { conta_destino_id: Number(l.contaDestinoId) } : {}),
    ...(l.destino ? { destino: l.destino } : {}),
    ...(l.categoriaId ? { categoria_id: Number(l.categoriaId) } : {}),
    ...(l.formaPagamento ? { forma_pagamento: l.formaPagamento } : {}),
    ...(l.caixinhaId ? { caixinha_id: Number(l.caixinhaId) } : {}),
    descricao: l.descricao,
  };
}

// --------------------------------------------------------------------------- //
// Resumo (Dashboard, Tabela Dinâmica, Mês-detalhe, saldo/fatura de Contas,
// total guardado da Wishlist — uma chamada só alimenta cinco telas)
// --------------------------------------------------------------------------- //

export interface CarteirasConta {
  contaId: string;
  nome: string;
  cor: string;
  saldo: number;
  guardado: number;
}

export interface GastoCategoria {
  categoria: string;
  total: number;
  percentual: number;
}

export interface ResumoMes {
  mes: number;
  nomeMes: string;
  entradas: number;
  /** LÍQUIDA (ADR-21): gastos menos estornos. Para o bruto, some `estornos` de volta. */
  saidas: number;
  /** Quanto foi estornado no mês — já descontado de `saidas`. */
  estornos: number;
  guardadoNoMes: number;
  saldo: number;
  saldoInicial: number;
  guardadoAcumulado: number;
  rendimentos: number;
  perdas: number;
  transferido: number;
  porConta: CarteirasConta[];
  porCartao: CarteirasConta[];
  gastosPorCategoria: GastoCategoria[];
}

export interface ResumoAno {
  ano: number;
  arquivado: boolean;
  totalGuardado: number;
  saldoFinal: number;
  totalEntradas: number;
  /** Líquido de estornos, como `saidas` de cada mês. */
  totalSaidas: number;
  totalEstornos: number;
  porConta: CarteirasConta[];
  porCartao: CarteirasConta[];
  meses: ResumoMes[];
}

interface CarteirasContaOut {
  conta_id: number;
  nome: string;
  cor: string;
  saldo: string;
  guardado: string;
}
interface GastoCategoriaOut {
  categoria: string;
  total: string;
  percentual: number;
}
interface ResumoMesOut {
  mes: number;
  nome_mes: string;
  entradas: string;
  saidas: string;
  estornos: string;
  guardado_no_mes: string;
  saldo: string;
  saldo_inicial: string;
  guardado_acumulado: string;
  rendimentos: string;
  perdas: string;
  transferido: string;
  por_conta: CarteirasContaOut[];
  por_cartao: CarteirasContaOut[];
  gastos_por_categoria: GastoCategoriaOut[];
}
interface ResumoAnoOut {
  ano: number;
  arquivado: boolean;
  total_guardado: string;
  saldo_final: string;
  total_entradas: string;
  total_saidas: string;
  total_estornos: string;
  por_conta: CarteirasContaOut[];
  por_cartao: CarteirasContaOut[];
  meses: ResumoMesOut[];
}

const paraCarteiras = (out: CarteirasContaOut): CarteirasConta => ({
  contaId: String(out.conta_id),
  nome: out.nome,
  cor: out.cor,
  saldo: n(out.saldo),
  guardado: n(out.guardado),
});

const paraGastoCategoria = (out: GastoCategoriaOut): GastoCategoria => ({
  categoria: out.categoria,
  total: n(out.total),
  percentual: out.percentual,
});

const paraResumoMes = (out: ResumoMesOut): ResumoMes => ({
  mes: out.mes,
  nomeMes: out.nome_mes,
  entradas: n(out.entradas),
  saidas: n(out.saidas),
  estornos: n(out.estornos),
  guardadoNoMes: n(out.guardado_no_mes),
  saldo: n(out.saldo),
  saldoInicial: n(out.saldo_inicial),
  guardadoAcumulado: n(out.guardado_acumulado),
  rendimentos: n(out.rendimentos),
  perdas: n(out.perdas),
  transferido: n(out.transferido),
  porConta: out.por_conta.map(paraCarteiras),
  porCartao: out.por_cartao.map(paraCarteiras),
  gastosPorCategoria: out.gastos_por_categoria.map(paraGastoCategoria),
});

const paraResumoAno = (out: ResumoAnoOut): ResumoAno => ({
  ano: out.ano,
  arquivado: out.arquivado,
  totalGuardado: n(out.total_guardado),
  saldoFinal: n(out.saldo_final),
  totalEntradas: n(out.total_entradas),
  totalSaidas: n(out.total_saidas),
  totalEstornos: n(out.total_estornos),
  porConta: out.por_conta.map(paraCarteiras),
  porCartao: out.por_cartao.map(paraCarteiras),
  meses: out.meses.map(paraResumoMes),
});

// --------------------------------------------------------------------------- //
// Filtros da lista de lançamentos (seção 23 da spec)
// --------------------------------------------------------------------------- //

/**
 * Filtros de `GET /anos/{ano}/lancamentos`, todos opcionais e combinados com
 * "e". São feitos **no servidor**; só a busca por texto fica no cliente.
 */
export interface FiltrosDeLancamentosApi {
  mes?: number;
  tipo?: TipoLancamento;
  categoriaId?: string;
  contaId?: string;
  /** Sempre restringe a saídas; com outro `tipo` o servidor responde 422. */
  formaPagamento?: FormaPagamentoFiltro;
  /** `true` = só parcelas (do botão Parcelar ou importadas de fatura). */
  parcelado?: boolean;
  /** Inclusivos. `valorMin` maior que `valorMax` o servidor recusa (422). */
  valorMin?: number;
  valorMax?: number;
}

// --------------------------------------------------------------------------- //
// Fatura de cartão
// --------------------------------------------------------------------------- //

/**
 * Situação da fatura, **calculada** pelo backend do valor em aberto e dos
 * pagamentos do mês (ADR-22). Antes era "pendente" | "pago", gravado uma vez por
 * mês — e podia contradizer o valor: pagou, comprou de novo, e o botão de pagar
 * sumia com dinheiro em aberto.
 *
 * | em aberto | pagamentos no mês | situação   |
 * | --------- | ----------------- | ---------- |
 * | > 0       | nenhum            | pendente   |
 * | > 0       | algum             | parcial    |
 * | ≤ 0       | algum             | paga       |
 * | ≤ 0       | nenhum            | sem_valor  |
 */
export type SituacaoFatura = "pendente" | "parcial" | "paga" | "sem_valor";

export interface Fatura {
  cartaoId: string;
  ano: number;
  mes: number;
  /** Negativo = crédito a favor (pagou a mais, ou estorno maior que a fatura). */
  valorEmAberto: number;
  /** Fatura do mês + parcelas futuras já contratadas (spec, seção 24). */
  totalComprometido: number;
  /** Soma dos pagamentos com data dentro do mês. */
  totalPagoNoMes: number;
  situacao: SituacaoFatura;
  /** Os pagamentos do mês, do mais antigo ao mais novo — cada um é um lançamento. */
  pagamentos: Lancamento[];
  diaVencimento: number;
}

interface FaturaOut {
  cartao_id: number;
  ano: number;
  mes: number;
  valor_em_aberto: string;
  total_comprometido: string;
  total_pago_no_mes: string;
  situacao: SituacaoFatura;
  pagamentos: LancamentoOut[];
  dia_vencimento: number;
}

/**
 * O que a pessoa informa ao pagar (ADR-22). Tudo opcional menos a origem na tela.
 * O backend **recusa** (422), em vez de ignorar, os campos que contradizem a
 * origem: `terceiro` com conta de pagamento, ou `conta` com nome de pagador.
 */
export interface FaturaPagarDados {
  /** Omitido = tudo que está em aberto. */
  valor?: number;
  origem: "conta" | "terceiro";
  /** Só com origem `conta`. */
  contaPagamentoId?: string;
  /** Só com origem `terceiro`; opcional, vai para a descrição. */
  pagador?: string;
  /** ISO yyyy-mm-dd, do mês da fatura. Omitido = dia do vencimento. */
  data?: string;
}

const paraFatura = (out: FaturaOut): Fatura => ({
  cartaoId: String(out.cartao_id),
  ano: out.ano,
  mes: out.mes,
  valorEmAberto: n(out.valor_em_aberto),
  totalComprometido: n(out.total_comprometido),
  totalPagoNoMes: n(out.total_pago_no_mes),
  situacao: out.situacao,
  pagamentos: out.pagamentos.map(paraLancamento),
  diaVencimento: out.dia_vencimento,
});

// --------------------------------------------------------------------------- //
// Gasto fixo
// --------------------------------------------------------------------------- //

interface GastoFixoMensalOut {
  mes: number;
  situacao: "pendente" | "pago";
  lancamento_id: number | null;
}
interface GastoFixoOut {
  id: number;
  ano_id: number;
  descricao: string;
  valor: string;
  dia_vencimento: number;
  forma_pagamento: FormaPagamento | null;
  categoria_id: number | null;
  conta_id: number;
  ativo: boolean;
  meses: GastoFixoMensalOut[];
}

function paraGastoFixo(out: GastoFixoOut): GastoFixo {
  const situacoes: Record<number, "pago" | "pendente"> = {};
  for (const m of out.meses) situacoes[m.mes] = m.situacao;
  return {
    id: String(out.id),
    descricao: out.descricao,
    valor: n(out.valor),
    diaVencimento: out.dia_vencimento,
    contaId: String(out.conta_id),
    ...(out.categoria_id != null ? { categoriaId: String(out.categoria_id) } : {}),
    ...(out.forma_pagamento ? { formaPagamento: out.forma_pagamento } : {}),
    ativo: out.ativo,
    situacoes,
  };
}

// --------------------------------------------------------------------------- //
// Wishlist
// --------------------------------------------------------------------------- //

interface DesejoOut {
  id: number;
  ano_id: number;
  desejo: string;
  valor: string;
  importancia: Importancia;
  somar: boolean;
  comprado: boolean;
}

function paraDesejo(out: DesejoOut): Desejo {
  return {
    id: String(out.id),
    desejo: out.desejo,
    valor: n(out.valor),
    importancia: out.importancia,
    somar: out.somar,
    comprado: out.comprado,
  };
}

export interface TotalWishlist {
  totalMarcado: number;
  totalGeral: number;
  quantidadeMarcada: number;
}

// --------------------------------------------------------------------------- //
// Meta de poupança (ADR-06) — duas formas simultâneas possíveis (mensal e
// com prazo), progresso sempre calculado no backend, nunca resomado aqui.
// --------------------------------------------------------------------------- //

export type TipoMetaPoupanca = "mensal" | "prazo";

interface MetaAtivaMensalOut {
  id: number;
  nome: string | null;
  wishlist_item_id: number | null;
  valor_alvo: string;
  guardado_no_mes: string;
  percentual: number;
}

interface MetaAtivaPrazoOut {
  id: number;
  nome: string | null;
  wishlist_item_id: number | null;
  valor_alvo: string;
  data_alvo: string;
  dias_restantes: number;
  guardado_acumulado: string;
  percentual: number;
}

interface MetasAtivasOut {
  mensais: MetaAtivaMensalOut[];
  prazos: MetaAtivaPrazoOut[];
}

export interface MetaAtivaMensal {
  id: string;
  nome: string | null;
  wishlistItemId: string | null;
  valorAlvo: number;
  guardadoNoMes: number;
  percentual: number;
}

export interface MetaAtivaPrazo {
  id: string;
  nome: string | null;
  wishlistItemId: string | null;
  valorAlvo: number;
  dataAlvo: string;
  diasRestantes: number;
  guardadoAcumulado: number;
  percentual: number;
}

// Duas listas, não um par nulável (ADR-13): várias metas do mesmo tipo podem
// valer ao mesmo tempo desde que criar uma deixou de aposentar a anterior.
export interface MetasAtivas {
  mensais: MetaAtivaMensal[];
  prazos: MetaAtivaPrazo[];
}

function paraMetasAtivas(out: MetasAtivasOut): MetasAtivas {
  return {
    mensais: out.mensais.map((m) => ({
      id: String(m.id),
      nome: m.nome,
      wishlistItemId: m.wishlist_item_id != null ? String(m.wishlist_item_id) : null,
      valorAlvo: n(m.valor_alvo),
      guardadoNoMes: n(m.guardado_no_mes),
      percentual: m.percentual,
    })),
    prazos: out.prazos.map((m) => ({
      id: String(m.id),
      nome: m.nome,
      wishlistItemId: m.wishlist_item_id != null ? String(m.wishlist_item_id) : null,
      valorAlvo: n(m.valor_alvo),
      dataAlvo: m.data_alvo,
      diasRestantes: m.dias_restantes,
      guardadoAcumulado: n(m.guardado_acumulado),
      percentual: m.percentual,
    })),
  };
}

interface MetaPoupancaOut {
  id: number;
  tipo: TipoMetaPoupanca;
  valor_alvo: string;
  data_alvo: string | null;
  criada_em: string;
  ativa: boolean;
}

/** Lista crua (não o progresso já casado em "mensal"/"prazo") — usada só
 * para o `<select>` de "vincular a uma meta" ao criar/editar caixinha. */
export interface MetaPoupancaResumo {
  id: string;
  tipo: TipoMetaPoupanca;
  valorAlvo: number;
  dataAlvo: string | null;
}

function paraMetaPoupancaResumo(out: MetaPoupancaOut): MetaPoupancaResumo {
  return {
    id: String(out.id),
    tipo: out.tipo,
    valorAlvo: n(out.valor_alvo),
    dataAlvo: out.data_alvo,
  };
}

// --------------------------------------------------------------------------- //
// Caixinhas (ADR-10) — divisões nomeadas da reserva de uma conta. `saldo`
// nunca é resomado aqui: é sempre o que `GET .../caixinhas` já manda
// calculado (o backend deriva de `saldo_inicial` + lançamentos, não guarda
// coluna). Vinculável a uma `MetaPoupanca`, opcionalmente.
// --------------------------------------------------------------------------- //

interface CaixinhaOut {
  id: number;
  conta_id: number;
  nome: string;
  meta_id: number | null;
  saldo: string;
  criada_em: string;
  ativa: boolean;
}

function paraCaixinha(out: CaixinhaOut): Caixinha {
  return {
    id: String(out.id),
    contaId: String(out.conta_id),
    nome: out.nome,
    ...(out.meta_id != null ? { metaId: String(out.meta_id) } : {}),
    saldo: n(out.saldo),
    criadaEm: out.criada_em,
    ativa: out.ativa,
  };
}

// --------------------------------------------------------------------------- //
// Alertas de vencimento (ADR-06) — consulta computada, sem tabela própria;
// união discriminada por `tipo`, igual ao contrato do backend.
// --------------------------------------------------------------------------- //

interface AlertaGastoFixoOut {
  tipo: "gasto_fixo";
  gasto_fixo_id: number;
  nome: string;
  dia_vencimento: number;
  dias_restantes: number;
  valor: string;
}

interface AlertaFaturaOut {
  tipo: "fatura";
  cartao_id: number;
  nome_cartao: string;
  dia_vencimento_fatura: number;
  dias_restantes: number;
  valor: string;
}

type AlertaOut = AlertaGastoFixoOut | AlertaFaturaOut;

export type Alerta =
  | {
      tipo: "gasto_fixo";
      gastoFixoId: string;
      nome: string;
      diaVencimento: number;
      diasRestantes: number;
      valor: number;
    }
  | {
      tipo: "fatura";
      cartaoId: string;
      nomeCartao: string;
      diaVencimentoFatura: number;
      diasRestantes: number;
      valor: number;
    };

function paraAlerta(out: AlertaOut): Alerta {
  if (out.tipo === "fatura") {
    return {
      tipo: "fatura",
      cartaoId: String(out.cartao_id),
      nomeCartao: out.nome_cartao,
      diaVencimentoFatura: out.dia_vencimento_fatura,
      diasRestantes: out.dias_restantes,
      valor: n(out.valor),
    };
  }
  return {
    tipo: "gasto_fixo",
    gastoFixoId: String(out.gasto_fixo_id),
    nome: out.nome,
    diaVencimento: out.dia_vencimento,
    diasRestantes: out.dias_restantes,
    valor: n(out.valor),
  };
}

// --------------------------------------------------------------------------- //
// Importação de extrato — CSV, XLSX e OFX (ADR-08). Prévia não grava nada;
// confirmar cria os lançamentos aprovados. `tipo_sugerido` é `TipoLancamento`
// (9 valores) no OpenAPI, mas a prévia só produz entrada, saída e estorno na
// prática — tipado estreito aqui de propósito, mais fiel ao contrato real do
// que o schema gerado (ver especificacao-tecnica-funcional.md, seções 13 e 27).
// --------------------------------------------------------------------------- //

export type FormatoImportacao = "csv" | "xlsx" | "ofx" | "pdf";

/** O que a importação sabe criar. Estorno: linha negativa da fatura do cartão (ADR-21). */
export type TipoImportavel = "entrada" | "saida" | "estorno";

interface TransacaoPreviaOut {
  fitid: string;
  data: string;
  valor: string;
  descricao: string;
  tipo_sugerido: TipoImportavel;
  /** Só vem preenchida na fatura de cartão (sempre "credito"); extrato de conta vem `null`. */
  forma_pagamento_sugerida: FormaPagamento | null;
  categoria_sugerida_id: number | null;
  categoria_sugerida_nome: string | null;
  duplicado: boolean;
  possivel_repetido: boolean;
  fora_do_ano: boolean;
}

interface PreviaImportacaoOut {
  total_lidas: number;
  ja_importadas: number;
  transacoes: TransacaoPreviaOut[];
}

export interface TransacaoPrevia {
  fitid: string;
  data: string;
  valor: number;
  descricao: string;
  tipoSugerido: TipoImportavel;
  /**
   * Preenchida só ao importar a fatura de um cartão ("credito"). Precisa voltar
   * em `TransacaoParaConfirmar.formaPagamento`: sem ela, o backend recusa a
   * confirmação inteira (422) por a conta ser de cartão.
   */
  formaPagamentoSugerida: FormaPagamento | null;
  categoriaSugeridaId: string | null;
  categoriaSugeridaNome: string | null;
  duplicado: boolean;
  possivelRepetido: boolean;
  foraDoAno: boolean;
}

export interface PreviaImportacao {
  totalLidas: number;
  jaImportadas: number;
  transacoes: TransacaoPrevia[];
}

function paraPreviaImportacao(out: PreviaImportacaoOut): PreviaImportacao {
  return {
    totalLidas: out.total_lidas,
    jaImportadas: out.ja_importadas,
    transacoes: out.transacoes.map((t) => ({
      fitid: t.fitid,
      data: t.data,
      valor: n(t.valor),
      descricao: t.descricao,
      tipoSugerido: t.tipo_sugerido,
      formaPagamentoSugerida: t.forma_pagamento_sugerida ?? null,
      categoriaSugeridaId: t.categoria_sugerida_id != null ? String(t.categoria_sugerida_id) : null,
      categoriaSugeridaNome: t.categoria_sugerida_nome,
      duplicado: t.duplicado,
      possivelRepetido: t.possivel_repetido,
      foraDoAno: t.fora_do_ano,
    })),
  };
}

/** Uma linha marcada pra importar, já com os ajustes feitos na tela de conferência. */
export interface TransacaoParaConfirmar {
  fitid: string;
  data: string;
  valor: number;
  tipo: TipoImportavel;
  contaId: string;
  categoriaId?: string;
  /** Devolve `TransacaoPrevia.formaPagamentoSugerida` quando ela veio preenchida. */
  formaPagamento?: FormaPagamento;
  /** Preenchido = grava uma regra de categorização com este padrão ao confirmar. */
  aprenderPadrao?: string;
  descricao: string;
}

interface ResultadoImportacaoOut {
  importadas: number;
  ignoradas_duplicadas: number;
  regras_criadas: number;
}

export interface ResultadoImportacao {
  importadas: number;
  ignoradasDuplicadas: number;
  regrasCriadas: number;
}

// --------------------------------------------------------------------------- //
// Compra parcelada no cartão de crédito (ADR-14) — o cálculo (valor de cada
// parcela, e o total com juros quando houver) mora no backend; o frontend só
// manda os dados brutos que a pessoa digitou.
// --------------------------------------------------------------------------- //

export type ModoJuros = "valor" | "percentual";

interface CompraParceladaOut {
  id: number;
  descricao: string;
  conta_id: number;
  categoria_id: number | null;
  numero_parcelas: number;
  tem_juros: boolean;
  modo_juros: ModoJuros | null;
  taxa_juros_pct: string | null;
  valor_parcela: string;
  valor_total: string;
  criada_em: string;
  parcelas: LancamentoOut[];
}

export interface CompraParcelada {
  id: string;
  descricao: string;
  contaId: string;
  categoriaId: string | null;
  numeroParcelas: number;
  temJuros: boolean;
  modoJuros: ModoJuros | null;
  taxaJurosPct: number | null;
  valorParcela: number;
  valorTotal: number;
  criadaEm: string;
  parcelas: Lancamento[];
}

function paraCompraParcelada(out: CompraParceladaOut): CompraParcelada {
  return {
    id: String(out.id),
    descricao: out.descricao,
    contaId: String(out.conta_id),
    categoriaId: out.categoria_id != null ? String(out.categoria_id) : null,
    numeroParcelas: out.numero_parcelas,
    temJuros: out.tem_juros,
    modoJuros: out.modo_juros,
    taxaJurosPct: out.taxa_juros_pct != null ? n(out.taxa_juros_pct) : null,
    valorParcela: n(out.valor_parcela),
    valorTotal: n(out.valor_total),
    criadaEm: out.criada_em,
    parcelas: out.parcelas.map(paraLancamento),
  };
}

/** Três combinações válidas, e só três (ADR-14) — o backend recusa qualquer
 * campo que não pertença ao modo escolhido, então o tipo aqui já impede
 * montar uma combinação inválida antes mesmo de mandar pro servidor. */
export type CompraParceladaCriarDados = {
  descricao: string;
  contaId: string;
  categoriaId?: string;
  dataPrimeiraParcela: string;
  numeroParcelas: number;
} & (
  | { temJuros: false; valorTotal: number }
  | { temJuros: true; modoJuros: "valor"; valorParcela: number }
  | { temJuros: true; modoJuros: "percentual"; valorTotal: number; taxaJurosPct: number }
);

// --------------------------------------------------------------------------- //
// A API
// --------------------------------------------------------------------------- //

export const api = {
  // Autenticação
  login: async (email: string, senha: string) => {
    const dados = await requisitar<TokenOut>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, senha }),
    });
    sessao.guardar(dados.token);
    return dados;
  },
  eu: () => requisitar<UsuarioOut>("/auth/eu").then(paraUsuario),
  atualizarEu: (
    dados: Partial<{
      nome: string;
      alertasEmailAtivo: boolean;
      mostrarOrcamentoCategoria: boolean;
    }>,
  ) =>
    requisitar<UsuarioOut>("/auth/eu", {
      method: "PATCH",
      body: JSON.stringify({
        ...(dados.nome !== undefined ? { nome: dados.nome } : {}),
        ...(dados.alertasEmailAtivo !== undefined
          ? { alertas_email_ativo: dados.alertasEmailAtivo }
          : {}),
        ...(dados.mostrarOrcamentoCategoria !== undefined
          ? { mostrar_orcamento_categoria: dados.mostrarOrcamentoCategoria }
          : {}),
      }),
    }).then(paraUsuario),

  // Espaços (ADR-15)
  trocarEspacoAtual: (espacoId: string) =>
    requisitar<UsuarioOut>("/auth/espaco-atual", {
      method: "PATCH",
      body: JSON.stringify({ espaco_id: Number(espacoId) }),
    }).then(paraUsuario),
  renomearEspaco: (espacoId: string, nome: string) =>
    requisitar<{ id: number; nome: string }>(`/espacos/${espacoId}`, {
      method: "PATCH",
      body: JSON.stringify({ nome }),
    }),
  listarMembrosEspaco: (espacoId: string) =>
    requisitar<MembroEspacoOut[]>(`/espacos/${espacoId}/membros`).then((l) =>
      l.map(paraMembroEspaco),
    ),
  removerMembroEspaco: (espacoId: string, usuarioId: string) =>
    requisitar<void>(`/espacos/${espacoId}/membros/${usuarioId}`, { method: "DELETE" }),
  // Devolve o JSON como veio (valores monetários já são string) — a tela só o
  // salva num arquivo, não o interpreta.
  exportarEspaco: (espacoId: string) => requisitar<unknown>(`/espacos/${espacoId}/exportar`),
  // 401 aqui é "senha errada", não "sessão expirada" — ver `OpcoesRequisicao`.
  apagarConta: (senha: string) =>
    requisitar<void>(
      "/auth/eu",
      { method: "DELETE", body: JSON.stringify({ senha }) },
      { tratar401ComoErro: true },
    ),

  // Resumo
  resumo: (ano: number) => requisitar<ResumoAnoOut>(`/anos/${ano}/resumo`).then(paraResumoAno),

  // Categorias
  listarCategorias: () =>
    requisitar<CategoriaOut[]>("/categorias").then((l) => l.map(paraCategoria)),
  criarCategoria: (dados: { nome: string; cor?: string; limiteMensal?: number }) =>
    requisitar<CategoriaOut>("/categorias", {
      method: "POST",
      body: JSON.stringify({
        nome: dados.nome,
        ...(dados.cor ? { cor: dados.cor } : {}),
        ...(dados.limiteMensal ? { limite_mensal: s(dados.limiteMensal) } : {}),
      }),
    }).then(paraCategoria),
  atualizarCategoria: (
    id: string,
    dados: Partial<{ nome: string; cor: string; ativa: boolean; limiteMensal: number | null }>,
  ) =>
    requisitar<CategoriaOut>(`/categorias/${id}`, {
      method: "PATCH",
      body: JSON.stringify({
        ...(dados.nome !== undefined ? { nome: dados.nome } : {}),
        ...(dados.cor !== undefined ? { cor: dados.cor } : {}),
        ...(dados.ativa !== undefined ? { ativa: dados.ativa } : {}),
        // `null` explícito remove o limite; campo ausente não mexe nele
        // (ADR-11) — o `!== undefined` aqui é o que preserva essa distinção.
        ...(dados.limiteMensal !== undefined
          ? { limite_mensal: dados.limiteMensal != null ? s(dados.limiteMensal) : null }
          : {}),
      }),
    }).then(paraCategoria),
  excluirCategoria: (id: string) => requisitar<void>(`/categorias/${id}`, { method: "DELETE" }),

  // Contas
  listarContas: (tipo?: TipoConta) =>
    requisitar<ContaOut[]>(`/contas${tipo ? `?tipo=${tipo}` : ""}`).then((l) => l.map(paraConta)),
  criarConta: (dados: {
    nome: string;
    cor?: string;
    tipo?: TipoConta;
    diaVencimentoFatura?: number | null;
    diaFechamentoFatura?: number | null;
  }) =>
    requisitar<ContaOut>("/contas", {
      method: "POST",
      body: JSON.stringify({
        nome: dados.nome,
        ...(dados.cor ? { cor: dados.cor } : {}),
        ...(dados.tipo ? { tipo: dados.tipo } : {}),
        ...(dados.diaVencimentoFatura !== undefined
          ? { dia_vencimento_fatura: dados.diaVencimentoFatura }
          : {}),
        ...(dados.diaFechamentoFatura !== undefined
          ? { dia_fechamento_fatura: dados.diaFechamentoFatura }
          : {}),
      }),
    }).then(paraConta),
  atualizarConta: (id: string, dados: ContaAtualizarDados) =>
    requisitar<ContaOut>(`/contas/${id}`, {
      method: "PATCH",
      body: JSON.stringify({
        ...(dados.nome !== undefined ? { nome: dados.nome } : {}),
        ...(dados.cor !== undefined ? { cor: dados.cor } : {}),
        ...(dados.tipo !== undefined ? { tipo: dados.tipo } : {}),
        ...(dados.diaVencimentoFatura !== undefined
          ? { dia_vencimento_fatura: dados.diaVencimentoFatura }
          : {}),
        // `null` vai de propósito: é como se tira o dia de fechamento.
        ...(dados.diaFechamentoFatura !== undefined
          ? { dia_fechamento_fatura: dados.diaFechamentoFatura }
          : {}),
        ...(dados.vigenteDesde !== undefined ? { vigente_desde: dados.vigenteDesde } : {}),
      }),
    }).then(paraConta),
  excluirConta: (id: string) => requisitar<void>(`/contas/${id}`, { method: "DELETE" }),
  // Histórico dos dias do cartão (ADR-23). Do mais antigo ao mais novo.
  listarCiclosDeFatura: (contaId: string) =>
    requisitar<CicloFaturaOut[]>(`/contas/${contaId}/ciclos-fatura`).then((l) =>
      l.map(paraCicloFatura),
    ),
  desfazerMudancaDeDia: (contaId: string, cicloId: string) =>
    requisitar<void>(`/contas/${contaId}/ciclos-fatura/${cicloId}`, { method: "DELETE" }),

  // Lançamentos
  listarLancamentos: (ano: number, filtros?: FiltrosDeLancamentosApi) => {
    const params = new URLSearchParams();
    if (filtros?.mes) params.set("mes", String(filtros.mes));
    if (filtros?.tipo) params.set("tipo", filtros.tipo);
    if (filtros?.categoriaId) params.set("categoria_id", filtros.categoriaId);
    if (filtros?.contaId) params.set("conta_id", filtros.contaId);
    if (filtros?.formaPagamento) params.set("forma_pagamento", filtros.formaPagamento);
    // Só "sim": o filtro é um liga/desliga, e `parcelado=false` ("só as que não
    // são parceladas") não é uma opção da tela.
    if (filtros?.parcelado) params.set("parcelado", "true");
    // Decimal como string, com duas casas (como o resto do contrato).
    if (filtros?.valorMin !== undefined) params.set("valor_min", filtros.valorMin.toFixed(2));
    if (filtros?.valorMax !== undefined) params.set("valor_max", filtros.valorMax.toFixed(2));
    const query = params.toString();
    return requisitar<LancamentoOut[]>(`/anos/${ano}/lancamentos${query ? `?${query}` : ""}`).then(
      (l) => l.map(paraLancamento),
    );
  },
  criarLancamento: (ano: number, dados: Omit<Lancamento, "id">) =>
    requisitar<LancamentoOut>(`/anos/${ano}/lancamentos`, {
      method: "POST",
      body: JSON.stringify(paraLancamentoCriar(dados)),
    }).then(paraLancamento),
  atualizarLancamento: (ano: number, id: string, dados: Omit<Lancamento, "id">) =>
    requisitar<LancamentoOut>(`/anos/${ano}/lancamentos/${id}`, {
      method: "PATCH",
      body: JSON.stringify(paraLancamentoCriar(dados)),
    }).then(paraLancamento),
  excluirLancamento: (ano: number, id: string) =>
    requisitar<void>(`/anos/${ano}/lancamentos/${id}`, { method: "DELETE" }),

  // Gastos fixos
  listarGastosFixos: (ano: number) =>
    requisitar<GastoFixoOut[]>(`/anos/${ano}/gastos-fixos`).then((l) => l.map(paraGastoFixo)),
  criarGastoFixo: (
    ano: number,
    dados: {
      descricao: string;
      valor: number;
      diaVencimento: number;
      contaId: string;
      categoriaId?: string;
      formaPagamento?: FormaPagamento;
    },
  ) =>
    requisitar<GastoFixoOut>(`/anos/${ano}/gastos-fixos`, {
      method: "POST",
      body: JSON.stringify({
        descricao: dados.descricao,
        valor: s(dados.valor),
        dia_vencimento: dados.diaVencimento,
        conta_id: Number(dados.contaId),
        ...(dados.categoriaId ? { categoria_id: Number(dados.categoriaId) } : {}),
        ...(dados.formaPagamento ? { forma_pagamento: dados.formaPagamento } : {}),
      }),
    }).then(paraGastoFixo),
  atualizarGastoFixo: (
    ano: number,
    id: string,
    dados: Partial<{
      descricao: string;
      valor: number;
      diaVencimento: number;
      contaId: string;
      categoriaId: string;
      formaPagamento: FormaPagamento;
      ativo: boolean;
    }>,
  ) =>
    requisitar<GastoFixoOut>(`/anos/${ano}/gastos-fixos/${id}`, {
      method: "PATCH",
      body: JSON.stringify({
        ...(dados.descricao !== undefined ? { descricao: dados.descricao } : {}),
        ...(dados.valor !== undefined ? { valor: s(dados.valor) } : {}),
        ...(dados.diaVencimento !== undefined ? { dia_vencimento: dados.diaVencimento } : {}),
        ...(dados.contaId !== undefined ? { conta_id: Number(dados.contaId) } : {}),
        ...(dados.categoriaId !== undefined ? { categoria_id: Number(dados.categoriaId) } : {}),
        ...(dados.formaPagamento !== undefined ? { forma_pagamento: dados.formaPagamento } : {}),
        ...(dados.ativo !== undefined ? { ativo: dados.ativo } : {}),
      }),
    }).then(paraGastoFixo),
  excluirGastoFixo: (ano: number, id: string) =>
    requisitar<void>(`/anos/${ano}/gastos-fixos/${id}`, { method: "DELETE" }),
  pagarGastoFixo: (ano: number, id: string, mes: number) =>
    requisitar<LancamentoOut>(`/anos/${ano}/gastos-fixos/${id}/meses/${mes}/pagar`, {
      method: "POST",
    }).then(paraLancamento),
  desfazerGastoFixo: (ano: number, id: string, mes: number) =>
    requisitar<void>(`/anos/${ano}/gastos-fixos/${id}/meses/${mes}/desfazer`, { method: "POST" }),

  // Fatura de cartão
  fatura: (ano: number, cartaoId: string, mes: number) =>
    requisitar<FaturaOut>(`/anos/${ano}/cartoes/${cartaoId}/fatura/${mes}`).then(paraFatura),
  // Registra UM pagamento; pode haver vários por mês. Desfazer um pagamento não
  // tem rota própria: é `excluirLancamento` com o id que vem em `pagamentos`
  // (a rota `…/desfazer` responde 410 Gone desde o ADR-22).
  pagarFatura: (ano: number, cartaoId: string, mes: number, dados: FaturaPagarDados) =>
    requisitar<LancamentoOut>(`/anos/${ano}/cartoes/${cartaoId}/fatura/${mes}/pagar`, {
      method: "POST",
      body: JSON.stringify({
        origem: dados.origem,
        // Sempre com duas casas: o backend recusa mais que isso, e um número
        // digitado como 150,5 não pode virar "150.50000000000001".
        ...(dados.valor !== undefined ? { valor: dados.valor.toFixed(2) } : {}),
        ...(dados.origem === "conta" && dados.contaPagamentoId
          ? { conta_pagamento_id: Number(dados.contaPagamentoId) }
          : {}),
        ...(dados.origem === "terceiro" && dados.pagador?.trim()
          ? { pagador: dados.pagador.trim() }
          : {}),
        ...(dados.data ? { data: dados.data } : {}),
      }),
    }).then(paraLancamento),

  // Wishlist
  listarWishlist: (ano: number) =>
    requisitar<DesejoOut[]>(`/anos/${ano}/wishlist`).then((l) => l.map(paraDesejo)),
  totalWishlist: (ano: number) =>
    requisitar<{ total_marcado: string; total_geral: string; quantidade_marcada: number }>(
      `/anos/${ano}/wishlist/total`,
    ).then((out) => ({
      totalMarcado: n(out.total_marcado),
      totalGeral: n(out.total_geral),
      quantidadeMarcada: out.quantidade_marcada,
    })),
  criarDesejo: (ano: number, dados: Omit<Desejo, "id" | "comprado">) =>
    requisitar<DesejoOut>(`/anos/${ano}/wishlist`, {
      method: "POST",
      body: JSON.stringify({
        desejo: dados.desejo,
        valor: s(dados.valor),
        importancia: dados.importancia,
        somar: dados.somar,
      }),
    }).then(paraDesejo),
  atualizarDesejo: (ano: number, id: string, dados: Partial<Omit<Desejo, "id">>) =>
    requisitar<DesejoOut>(`/anos/${ano}/wishlist/${id}`, {
      method: "PATCH",
      body: JSON.stringify({
        ...(dados.desejo !== undefined ? { desejo: dados.desejo } : {}),
        ...(dados.valor !== undefined ? { valor: s(dados.valor) } : {}),
        ...(dados.importancia !== undefined ? { importancia: dados.importancia } : {}),
        ...(dados.somar !== undefined ? { somar: dados.somar } : {}),
        ...(dados.comprado !== undefined ? { comprado: dados.comprado } : {}),
      }),
    }).then(paraDesejo),
  excluirDesejo: (ano: number, id: string) =>
    requisitar<void>(`/anos/${ano}/wishlist/${id}`, { method: "DELETE" }),

  // Meta de poupança
  metasAtivas: () => requisitar<MetasAtivasOut>("/metas-poupanca/ativas").then(paraMetasAtivas),
  listarMetasPoupanca: () =>
    requisitar<MetaPoupancaOut[]>("/metas-poupanca").then((l) => l.map(paraMetaPoupancaResumo)),
  criarMetaPoupanca: (dados: {
    tipo: TipoMetaPoupanca;
    valorAlvo: number;
    dataAlvo?: string;
    nome?: string;
    wishlistItemId?: string;
  }) =>
    requisitar<void>("/metas-poupanca", {
      method: "POST",
      body: JSON.stringify({
        tipo: dados.tipo,
        valor_alvo: s(dados.valorAlvo),
        ...(dados.dataAlvo ? { data_alvo: dados.dataAlvo } : {}),
        ...(dados.nome ? { nome: dados.nome } : {}),
        ...(dados.wishlistItemId ? { wishlist_item_id: Number(dados.wishlistItemId) } : {}),
      }),
    }),
  excluirMetaPoupanca: (id: string) =>
    requisitar<void>(`/metas-poupanca/${id}`, { method: "DELETE" }),

  // Alertas de vencimento
  alertas: () => requisitar<AlertaOut[]>("/alertas").then((l) => l.map(paraAlerta)),

  // Importação de extrato (ADR-08)
  previaImportacao: (ano: number, arquivo: File, formato: FormatoImportacao) => {
    const corpo = new FormData();
    corpo.append("arquivo", arquivo);
    corpo.append("formato", formato);
    return requisitar<PreviaImportacaoOut>(`/anos/${ano}/importacao/previa`, {
      method: "POST",
      body: corpo,
    }).then(paraPreviaImportacao);
  },
  confirmarImportacao: (ano: number, transacoes: TransacaoParaConfirmar[]) =>
    requisitar<ResultadoImportacaoOut>(`/anos/${ano}/importacao/confirmar`, {
      method: "POST",
      body: JSON.stringify({
        transacoes: transacoes.map((t) => ({
          fitid: t.fitid,
          data: t.data,
          valor: s(t.valor),
          tipo: t.tipo,
          conta_id: Number(t.contaId),
          ...(t.categoriaId ? { categoria_id: Number(t.categoriaId) } : {}),
          ...(t.formaPagamento ? { forma_pagamento: t.formaPagamento } : {}),
          ...(t.aprenderPadrao ? { aprender_padrao: t.aprenderPadrao } : {}),
          descricao: t.descricao,
        })),
      }),
    }).then((out): ResultadoImportacao => ({
      importadas: out.importadas,
      ignoradasDuplicadas: out.ignoradas_duplicadas,
      regrasCriadas: out.regras_criadas,
    })),

  // Caixinhas (ADR-10)
  listarCaixinhas: (contaId: string, incluirInativas = false) =>
    requisitar<CaixinhaOut[]>(
      `/contas/${contaId}/caixinhas${incluirInativas ? "?incluir_inativas=true" : ""}`,
    ).then((l) => l.map(paraCaixinha)),
  criarCaixinha: (
    contaId: string,
    dados: { nome: string; metaId?: string; saldoInicial?: number },
  ) =>
    requisitar<CaixinhaOut>(`/contas/${contaId}/caixinhas`, {
      method: "POST",
      body: JSON.stringify({
        nome: dados.nome,
        ...(dados.metaId ? { meta_id: Number(dados.metaId) } : {}),
        ...(dados.saldoInicial ? { saldo_inicial: s(dados.saldoInicial) } : {}),
      }),
    }).then(paraCaixinha),
  atualizarCaixinha: (
    contaId: string,
    caixinhaId: string,
    // `saldoInicial` ausente não mexe no valor (o PATCH usa exclude_unset no
    // backend); `0` é o jeito de zerar — o backend recusa `null` com 422
    // ("a caixinha sempre tem um valor de partida, nem que seja zero"), por
    // isso não aceitamos `null` aqui também.
    dados: Partial<{ nome: string; metaId: string | null; saldoInicial: number }>,
  ) =>
    requisitar<CaixinhaOut>(`/contas/${contaId}/caixinhas/${caixinhaId}`, {
      method: "PATCH",
      body: JSON.stringify({
        ...(dados.nome !== undefined ? { nome: dados.nome } : {}),
        ...(dados.metaId !== undefined
          ? { meta_id: dados.metaId ? Number(dados.metaId) : null }
          : {}),
        ...(dados.saldoInicial !== undefined ? { saldo_inicial: s(dados.saldoInicial) } : {}),
      }),
    }).then(paraCaixinha),
  excluirCaixinha: (contaId: string, caixinhaId: string) =>
    requisitar<void>(`/contas/${contaId}/caixinhas/${caixinhaId}`, { method: "DELETE" }),
  transferirCaixinha: (
    contaId: string,
    dados: { caixinhaOrigemId: string; caixinhaDestinoId: string; valor: number },
  ) =>
    requisitar<CaixinhaOut>(`/contas/${contaId}/caixinhas/transferir`, {
      method: "POST",
      body: JSON.stringify({
        caixinha_origem_id: Number(dados.caixinhaOrigemId),
        caixinha_destino_id: Number(dados.caixinhaDestinoId),
        valor: s(dados.valor),
      }),
    }).then(paraCaixinha),

  // Compra parcelada no cartão de crédito (ADR-14)
  criarCompraParcelada: (ano: number, dados: CompraParceladaCriarDados) =>
    requisitar<CompraParceladaOut>(`/anos/${ano}/compras-parceladas`, {
      method: "POST",
      body: JSON.stringify({
        descricao: dados.descricao,
        conta_id: Number(dados.contaId),
        ...(dados.categoriaId ? { categoria_id: Number(dados.categoriaId) } : {}),
        data_primeira_parcela: dados.dataPrimeiraParcela,
        numero_parcelas: dados.numeroParcelas,
        tem_juros: dados.temJuros,
        ...(dados.temJuros
          ? {
              modo_juros: dados.modoJuros,
              ...(dados.modoJuros === "valor"
                ? { valor_parcela: s(dados.valorParcela) }
                : { valor_total: s(dados.valorTotal), taxa_juros_pct: s(dados.taxaJurosPct) }),
            }
          : { valor_total: s(dados.valorTotal) }),
      }),
    }).then(paraCompraParcelada),
  excluirCompraParcelada: (ano: number, id: string) =>
    requisitar<void>(`/anos/${ano}/compras-parceladas/${id}`, { method: "DELETE" }),
};
