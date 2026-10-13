import { useEffect, useRef } from "react";
import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { api, ErroApi } from "@/lib/api-client";
import { sessao } from "@/lib/sessao";

/**
 * Queries que **não** são dado de um espaço: quem está logado e se a sessão
 * vale. Todo o resto (anos, contas, lançamentos, metas, wishlist…) pertence
 * ao espaço que estava ativo — ver `limparDadosDeEspaco`.
 */
const CHAVES_FORA_DO_ESPACO = ["sessao", "usuario"];

/**
 * Esquece todo dado financeiro em cache e rebusca o que está na tela.
 *
 * `invalidateQueries` não basta aqui: ele deixa os dados antigos visíveis
 * enquanto rebusca, e aqui os dados antigos são **de outro espaço** (de outra
 * família, possivelmente). `resetQueries` apaga o dado e só então rebusca as
 * queries ativas — a tela mostra "carregando", nunca o espaço errado. Também
 * cobre as queries de telas que não estão montadas agora: ao visitá-las, não
 * existe nada em cache para mostrar por engano.
 */
export function limparDadosDeEspaco(qc: QueryClient) {
  return qc.resetQueries({
    predicate: (q) => !CHAVES_FORA_DO_ESPACO.includes(String(q.queryKey[0])),
  });
}

/**
 * Esquece **tudo** que estava em cache, menos o veredito da sessão, sem
 * rebuscar — para quando a sessão acabou (expirou, ou a conta foi apagada).
 * Quem entrar em seguida, possivelmente outra pessoa neste mesmo navegador,
 * não pode ver nada do que ficou: nem os dados financeiros, nem quem era a
 * pessoa logada (`usuario`).
 */
export function descartarDadosDaSessao(qc: QueryClient) {
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "sessao" });
}

const CHAVE_TROCA_DE_ESPACO = ["trocar-espaco"];

/**
 * O espaço ativo mora **no servidor, por pessoa** (ADR-15) — de propósito, para
 * que outro aparelho continue vendo o mesmo espaço. O custo: se a pessoa trocar
 * de espaço no celular, o computador dela passa a receber dados do espaço novo
 * sem ter feito nada, e o que está em cache aqui é do antigo. Sem isto, a tela
 * mostraria os dois misturados (um total de um espaço ao lado de uma lista do
 * outro) — dado financeiro errado, sem nenhum sinal de que está errado.
 *
 * Reage a **qualquer** mudança do `espacoAtualId` vinda de `GET /auth/eu`, exceto
 * a que a própria troca feita nesta aba provoca (`useTrocarEspaco` já recarrega
 * tudo; fazer de novo só repetiria as buscas). Passe `undefined` enquanto a
 * pessoa ainda não carregou.
 */
export function useReiniciarAoMudarDeEspaco(espacoAtualId: string | null | undefined) {
  const qc = useQueryClient();
  const emTroca = useIsMutating({ mutationKey: CHAVE_TROCA_DE_ESPACO }) > 0;
  const visto = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (espacoAtualId === undefined) return;
    if (visto.current !== undefined && visto.current !== espacoAtualId && !emTroca) {
      void limparDadosDeEspaco(qc);
    }
    visto.current = espacoAtualId;
  }, [espacoAtualId, emTroca, qc]);
}

/** Troca o espaço ativo (`PATCH /auth/espaco-atual`) e recarrega tudo. */
export function useTrocarEspaco() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: CHAVE_TROCA_DE_ESPACO,
    mutationFn: (espacoId: string) => api.trocarEspacoAtual(espacoId),
    onSuccess: async (usuario) => {
      // O PATCH já devolve o `UsuarioOut` novo — evita uma ida a mais.
      qc.setQueryData(["usuario"], usuario);
      // A troca vale do próximo pedido em diante (CONTRATO-API.md), e este já
      // é o próximo: pode rebuscar.
      await limparDadosDeEspaco(qc);
    },
  });
}

/** Quem participa de um espaço, com o papel de cada um. */
export function useMembrosEspaco(espacoId: string | null | undefined) {
  return useQuery({
    queryKey: ["espacos", espacoId, "membros"],
    queryFn: () => api.listarMembrosEspaco(espacoId!),
    enabled: !!espacoId,
    // 404 aqui é "esse espaço não é seu" (ADR-15) — repetir não muda nada.
    retry: (tentativas, erro) =>
      !(erro instanceof ErroApi && erro.status >= 400 && erro.status < 500) && tentativas < 2,
  });
}

export function useRenomearEspaco(espacoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (nome: string) => api.renomearEspaco(espacoId, nome),
    // O nome também mora em `GET /auth/eu` (`espacos[].nome`, do seletor).
    onSuccess: () => qc.invalidateQueries({ queryKey: ["usuario"] }),
  });
}

export function useRemoverMembroEspaco(espacoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (usuarioId: string) => api.removerMembroEspaco(espacoId, usuarioId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["espacos", espacoId, "membros"] }),
  });
}

export function useExportarEspaco() {
  return useMutation({
    mutationFn: (espacoId: string) => api.exportarEspaco(espacoId),
  });
}

/** `DELETE /auth/eu` — irreversível, pede a senha de novo. */
export function useApagarConta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (senha: string) => api.apagarConta(senha),
    onSuccess: () => {
      // Conta apagada: some token e cache, e o portão da sessão manda pro login.
      sessao.expirou();
    },
    onError: (erro) => {
      // 401 aqui quase sempre é senha errada, que não desloga (ver
      // `tratar401ComoErro`). Mas poderia ser um token que de fato expirou —
      // rebuscar a pessoa logada tira a dúvida: se expirou, esta chamada leva
      // o 401 global e desloga; se não, nada acontece.
      if (erro instanceof ErroApi && erro.status === 401) {
        qc.invalidateQueries({ queryKey: ["usuario"] });
      }
    },
  });
}
