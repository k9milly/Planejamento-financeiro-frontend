/**
 * Relógio da barra de tempo dos toasts (seção 25 da spec).
 *
 * O Sonner 2.0.7 conta o tempo de cada mensagem com um `setTimeout` interno e
 * **não avisa quando pausa** — não há evento nem atributo de "pausado". Lendo o
 * código dele, o tempo pausa quando QUALQUER uma destas três coisas é verdade:
 *
 *  1. `expanded` — o mouse está sobre as mensagens. É o único sinal visível de
 *     fora: o Sonner põe `data-expanded="true"` em cada mensagem.
 *  2. `interacting` — um ponteiro (dedo ou mouse) está pressionado numa
 *     mensagem: do `pointerdown` ao `pointerup` na lista (`<ol data-sonner-toaster>`).
 *     É estado interno, sem atributo; o jeito é escutar os mesmos eventos. O
 *     Sonner só escuta o `pointerup`; a barra escuta também `pointercancel` e
 *     `lostpointercapture`, e `toast-toque.ts` faz o Sonner enxergar os dois
 *     como `pointerup` (senão a pausa dele trava no celular).
 *  3. aba escondida (`document.hidden`).
 *
 * Uma animação CSS simples não serve: ela não sabe de nada disso e chegaria a
 * zero com a mensagem ainda na tela. Então a barra **espelha** o relógio do
 * Sonner: as mesmas três condições, a mesma conta de "quanto falta".
 *
 * Se uma versão futura do Sonner mudar essas condições, a barra e a mensagem
 * voltam a sair de sincronia — o teste `toast-tempo.test.tsx` documenta o que
 * se espera.
 */

/** Conta quanto falta de uma duração que pode ser pausada e retomada. */
export function criarCronometro(duracao: number) {
  let restante = duracao;
  // Quando o trecho atual começou; `null` = pausado.
  let inicio: number | null = null;

  return {
    iniciar(agora: number) {
      if (inicio === null) inicio = agora;
    },
    pausar(agora: number) {
      if (inicio !== null) {
        restante -= agora - inicio;
        inicio = null;
      }
    },
    rodando: () => inicio !== null,
    /** De 1 (acabou de começar) a 0 (acabou). */
    fracaoRestante(agora: number) {
      const gasto = inicio !== null ? agora - inicio : 0;
      return Math.min(1, Math.max(0, (restante - gasto) / duracao));
    },
  };
}

/**
 * Acompanha uma mensagem do Sonner e chama `desenhar(fracao)` enquanto o tempo
 * dela corre; congela quando o Sonner congela. Devolve a função que desfaz tudo.
 */
export function acompanharToast(opcoes: {
  duracao: number;
  /** O `<li data-sonner-toast>` da mensagem. */
  toast: HTMLElement;
  /** O `<ol data-sonner-toaster>` que contém as mensagens. */
  lista: HTMLElement | null;
  desenhar: (fracao: number) => void;
}): () => void {
  const { duracao, toast, lista, desenhar } = opcoes;
  // `Date.now()` como o Sonner, não `performance.now()`: assim as duas
  // contas usam o mesmo relógio.
  const agora = () => Date.now();
  const cronometro = criarCronometro(duracao);
  let interagindo = false;
  let quadro: number | null = null;

  const pausado = () => toast.dataset["expanded"] === "true" || interagindo || document.hidden;

  function cancelarQuadro() {
    if (quadro !== null) {
      cancelAnimationFrame(quadro);
      quadro = null;
    }
  }

  function atualizar() {
    quadro = null;
    const fracao = cronometro.fracaoRestante(agora());
    desenhar(fracao);
    if (cronometro.rodando() && fracao > 0) quadro = requestAnimationFrame(atualizar);
  }

  /** Confere de novo se está pausado e ajusta o relógio — chamada a cada sinal. */
  function sincronizar() {
    cancelarQuadro();
    if (pausado()) cronometro.pausar(agora());
    else cronometro.iniciar(agora());
    atualizar();
  }

  const aoPressionar = (evento: Event) => {
    // Mesma exceção do Sonner: mensagem não dispensável não conta como interação.
    const alvo = evento.target;
    if (alvo instanceof HTMLElement && alvo.dataset["dismissible"] === "false") return;
    interagindo = true;
    sincronizar();
  };
  const aoSoltar = () => {
    interagindo = false;
    sincronizar();
  };

  // `pointercancel` e `lostpointercapture` também encerram o toque (seção 29): o
  // navegador manda estes, e não `pointerup`, quando toma o toque para rolar a
  // tela. Sem eles a barra ficaria parada para sempre, ainda que o tempo da
  // mensagem já tivesse sido liberado (ver `toast-toque.ts`).
  const eventosQueSoltam = ["pointerup", "pointercancel", "lostpointercapture"] as const;

  const observador = new MutationObserver(sincronizar);
  observador.observe(toast, { attributes: true, attributeFilter: ["data-expanded"] });
  lista?.addEventListener("pointerdown", aoPressionar);
  for (const tipo of eventosQueSoltam) lista?.addEventListener(tipo, aoSoltar);
  document.addEventListener("visibilitychange", sincronizar);

  sincronizar();

  return () => {
    cancelarQuadro();
    observador.disconnect();
    lista?.removeEventListener("pointerdown", aoPressionar);
    for (const tipo of eventosQueSoltam) lista?.removeEventListener(tipo, aoSoltar);
    document.removeEventListener("visibilitychange", sincronizar);
  };
}
