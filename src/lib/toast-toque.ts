/**
 * Mensagens que não somem no celular (seção 29 da spec).
 *
 * ## O defeito
 *
 * O Sonner 2.0.7 (e a 2.0.8, a mais nova: o changelog dela não menciona isto)
 * pausa o tempo de TODAS as mensagens enquanto `expanded || interacting` for
 * verdade. Os dois são estados da lista (`<ol data-sonner-toaster>`), e no
 * celular os dois podem ficar ligados para sempre:
 *
 *  1. **Mouse fantasma.** `expanded` liga em `onMouseEnter`/`onMouseMove` e só
 *     desliga em `onMouseLeave`. Aparelho de toque não tem mouse: o navegador
 *     inventa eventos de mouse a partir dos toques. O "mouse" inventado fica
 *     parado onde o dedo tocou por último (o "Salvar" de um diálogo, que é
 *     justamente onde a mensagem de sucesso aparece) e nunca "sai".
 *  2. **Toque cancelado.** `interacting` liga em `pointerdown` e só desliga em
 *     `pointerup`. Quando o navegador toma o toque para si (rolagem, gesto do
 *     sistema, mensagem removida no meio do toque), ele manda `pointercancel`
 *     e `lostpointercapture`, **nunca** `pointerup`. O Sonner não escuta esses
 *     dois, então `interacting` fica ligado, e como é estado da lista, a pausa
 *     vale também para as mensagens SEGUINTES.
 *
 * ## A correção (sem mexer no código do Sonner)
 *
 * Atualizar o Sonner não resolve (ver acima) e `patch-package` prende o
 * projeto a uma versão. Então os eventos são interceptados por fora, em
 * `window`, na fase de captura (antes de o React ver):
 *
 *  - em aparelho sem mouse (`(hover: none)`), os eventos de mouse dentro da
 *    lista são engolidos: passar o dedo por cima não pausa; só segurar pausa;
 *  - `pointercancel` e `lostpointercapture` de um toque que começou na lista
 *    viram um `pointerup` de mentira. O Sonner trata como um toque terminado
 *    (desliga `interacting` e o estado de "arrastando" da mensagem) e a barra
 *    de `toast-tempo.ts` também, porque as duas escutam o mesmo evento;
 *  - **rede de segurança:** em aparelho sem mouse, cada mensagem também é
 *    fechada por um relógio nosso, no máximo `duração` depois do último toque
 *    solto, não importa que outro estado do Sonner tenha ficado preso.
 *
 * Em computador (com mouse) nada disto interfere: passar o mouse continua
 * pausando, como sempre foi.
 */

const SELETOR_DA_LISTA = "[data-sonner-toaster]";

/** Margem para o Sonner fechar sozinho primeiro; a rede de segurança é o plano B. */
const FOLGA_DA_REDE_DE_SEGURANCA = 300;

/** Um dedo "pressionado" há mais que isto é tratado como perdido, não como segurando. */
const LIMITE_DO_DEDO_NA_TELA = 30_000;

/** Aparelho sem mouse (celular, tablet)? Consulta na hora, porque pode mudar (teclado Bluetooth). */
export function semMouse(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(hover: none)").matches === true;
}

function dentroDaLista(alvo: EventTarget | null): boolean {
  return alvo instanceof Element && alvo.closest(SELETOR_DA_LISTA) !== null;
}

// ---------------------------------------------------------------------------
// Toques em andamento dentro da lista
// ---------------------------------------------------------------------------

/** pointerId → onde o toque começou e quando. */
const pressionados = new Map<number, { alvo: Element; desde: number }>();
/** Quando foi a última vez que o tempo esteve legitimamente pausado (dedo solto, aba voltou). */
let ultimaPausa = 0;

function dedoNaTela(): boolean {
  const agora = Date.now();
  for (const { desde } of pressionados.values()) {
    if (agora - desde < LIMITE_DO_DEDO_NA_TELA) return true;
  }
  return false;
}

function aoPressionar(evento: Event) {
  const toque = evento as PointerEvent;
  if (toque.target instanceof Element && dentroDaLista(toque.target)) {
    pressionados.set(toque.pointerId, { alvo: toque.target, desde: Date.now() });
  }
}

function aoSoltar(evento: Event) {
  if (pressionados.delete((evento as PointerEvent).pointerId)) ultimaPausa = Date.now();
}

/**
 * O navegador tomou o toque (`pointercancel`) ou soltou a captura sem avisar
 * (`lostpointercapture`). Se o toque ainda constava como pressionado, entrega
 * ao Sonner o `pointerup` que ele estava esperando.
 *
 * Um `lostpointercapture` normal vem logo DEPOIS de um `pointerup`; nesse caso
 * o toque já saiu de `pressionados` e nada é disparado.
 */
function aoCancelar(evento: Event) {
  const toque = evento as PointerEvent;
  const registro = pressionados.get(toque.pointerId);
  if (!registro) return;
  pressionados.delete(toque.pointerId);
  ultimaPausa = Date.now();

  // Se a mensagem já saiu da tela no meio do toque, avisa a lista (que o Sonner escuta).
  const onde = registro.alvo.isConnected ? registro.alvo : document.querySelector(SELETOR_DA_LISTA);
  onde?.dispatchEvent(
    new PointerEvent("pointerup", {
      bubbles: true,
      cancelable: true,
      pointerId: toque.pointerId,
      pointerType: toque.pointerType,
      isPrimary: toque.isPrimary,
    }),
  );
}

// ---------------------------------------------------------------------------
// Mouse fantasma
// ---------------------------------------------------------------------------

/**
 * Engole o evento de mouse que faria o Sonner achar que há um mouse em cima.
 *
 * Três casos, porque o React calcula "entrou"/"saiu" de um jeito indireto:
 *  - `mousemove` dentro da lista: o Sonner liga `expanded` a cada movimento;
 *  - `mouseover` dentro da lista;
 *  - `mouseout` de um elemento de fora **para** dentro da lista: no app de
 *    verdade o React conta a entrada por este evento, e não pelo `mouseover`.
 */
function aoMoverMouse(evento: Event) {
  if (!semMouse()) return;
  const entrandoNaLista =
    evento.type === "mouseout" && dentroDaLista((evento as MouseEvent).relatedTarget);
  if (entrandoNaLista || (evento.type !== "mouseout" && dentroDaLista(evento.target))) {
    evento.stopPropagation();
  }
}

function aoVoltarParaAAba() {
  if (!document.hidden) ultimaPausa = Date.now();
}

/**
 * Liga a proteção. Chamada uma vez, pelo `Toaster` (`components/ui/sonner.tsx`);
 * devolve a função que desliga.
 */
export function protegerToasterNoToque(): () => void {
  const ouvintes: Array<[string, EventListener]> = [
    ["pointerdown", aoPressionar],
    ["pointerup", aoSoltar],
    ["pointercancel", aoCancelar],
    ["lostpointercapture", aoCancelar],
    ["mouseover", aoMoverMouse],
    ["mouseout", aoMoverMouse],
    ["mousemove", aoMoverMouse],
  ];
  // Captura (`true`): roda antes de o React, que escuta mais embaixo, ver o evento.
  for (const [tipo, ouvinte] of ouvintes) window.addEventListener(tipo, ouvinte, true);
  document.addEventListener("visibilitychange", aoVoltarParaAAba);

  return () => {
    for (const [tipo, ouvinte] of ouvintes) window.removeEventListener(tipo, ouvinte, true);
    document.removeEventListener("visibilitychange", aoVoltarParaAAba);
    pressionados.clear();
    ultimaPausa = 0;
    for (const cancelar of vigias.values()) cancelar();
    vigias.clear();
  };
}

// ---------------------------------------------------------------------------
// Rede de segurança
// ---------------------------------------------------------------------------

/** id da mensagem → função que cancela o relógio dela. */
const vigias = new Map<string | number, () => void>();

/**
 * Em aparelho sem mouse, fecha a mensagem no máximo `duracao` depois do último
 * toque solto, aconteça o que acontecer com a pausa do Sonner.
 *
 * Não fecha enquanto há um dedo na mensagem nem com a aba escondida (são
 * pausas de verdade). `dispensar` é o `toast.dismiss` do Sonner.
 */
export function vigiarToast(
  id: string | number,
  duracao: number,
  dispensar: (id: string | number) => void,
): void {
  // Mesma id de novo = a mensagem foi atualizada no lugar: recomeça a contagem.
  vigias.get(id)?.();
  vigias.delete(id);
  if (!Number.isFinite(duracao) || !semMouse()) return;

  const criadaEm = Date.now();
  let relogio: ReturnType<typeof setTimeout>;

  const conferir = () => {
    if (dedoNaTela() || document.hidden) {
      if (document.hidden) ultimaPausa = Date.now();
      relogio = setTimeout(conferir, 250);
      return;
    }
    const prazo = Math.max(criadaEm, ultimaPausa) + duracao + FOLGA_DA_REDE_DE_SEGURANCA;
    const falta = prazo - Date.now();
    if (falta > 0) {
      relogio = setTimeout(conferir, falta);
      return;
    }
    vigias.delete(id);
    dispensar(id);
  };

  relogio = setTimeout(conferir, duracao + FOLGA_DA_REDE_DE_SEGURANCA);
  vigias.set(id, () => clearTimeout(relogio));
}
