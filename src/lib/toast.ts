/**
 * Mensagens (toasts) do app — seção 25 da spec.
 *
 * Use `toast` daqui, **não** o de `sonner`: ele tem a mesma API e acrescenta o
 * que o Sonner não faz sozinho:
 *
 *  - **duração por tipo**, definida só aqui (o `Toaster` do Sonner só aceita uma
 *    duração para todas): sucesso e informação somem em 2,5 s; erro e aviso em
 *    5 s, porque erro precisa ser lido;
 *  - **barra de tempo** no topo da mensagem (ver `BarraDeTempoToast`).
 *
 * Passar `{ duration }` numa chamada ainda vale e vence o padrão do tipo.
 */
import { createElement, Fragment } from "react";
import { toast as sonner, type ExternalToast } from "sonner";
import { BarraDeTempoToast } from "@/components/finance/BarraDeTempoToast";
import { vigiarToast } from "@/lib/toast-toque";

/** Quanto tempo cada tipo de mensagem fica na tela, em milissegundos. */
export const DURACAO_DO_TOAST = {
  success: 2500,
  info: 2500,
  error: 5000,
  warning: 5000,
} as const;

type TipoDeToast = keyof typeof DURACAO_DO_TOAST;
type Mensagem = Parameters<typeof sonner>[0];

function comBarra(mensagem: Mensagem, duracao: number) {
  return createElement(
    Fragment,
    null,
    typeof mensagem === "function" ? mensagem() : mensagem,
    createElement(BarraDeTempoToast, { duracao }),
  );
}

function exibir(
  tipo: TipoDeToast,
  chamar: (mensagem: Mensagem, opcoes: ExternalToast) => string | number,
  mensagem: Mensagem,
  opcoes?: ExternalToast,
) {
  const duration = opcoes?.duration ?? DURACAO_DO_TOAST[tipo];
  const id = chamar(comBarra(mensagem, duration), { ...opcoes, duration });
  // Plano B para a pausa do Sonner travar no celular (seção 29; ver `toast-toque.ts`).
  vigiarToast(id, duration, sonner.dismiss);
  return id;
}

const sucesso = (mensagem: Mensagem, opcoes?: ExternalToast) =>
  exibir("success", sonner.success, mensagem, opcoes);
const erro = (mensagem: Mensagem, opcoes?: ExternalToast) =>
  exibir("error", sonner.error, mensagem, opcoes);
const aviso = (mensagem: Mensagem, opcoes?: ExternalToast) =>
  exibir("warning", sonner.warning, mensagem, opcoes);
const informacao = (mensagem: Mensagem, opcoes?: ExternalToast) =>
  exibir("info", sonner.info, mensagem, opcoes);
// A mensagem "sem tipo" é neutra: tratada como informação (2,5 s).
const neutra = (mensagem: Mensagem, opcoes?: ExternalToast) =>
  exibir("info", sonner, mensagem, opcoes);

export const toast = Object.assign(neutra, {
  success: sucesso,
  error: erro,
  warning: aviso,
  info: informacao,
  message: neutra,
  dismiss: sonner.dismiss,
});
