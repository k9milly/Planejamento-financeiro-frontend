/**
 * Mensagens que não somem no celular (seção 29 da spec).
 *
 * Diferente de `toast.test.tsx` (que usa um Sonner de mentira), aqui roda o
 * **Sonner de verdade**: o defeito mora na pausa do tempo dele, e só aparece
 * com o código dele rodando. O relógio é falso (`vi.useFakeTimers`), então o
 * teste "espera" 10 segundos sem esperar de verdade.
 *
 * Cada teste conta quanto tempo a mensagem fica na tela depois de um gesto:
 *
 *  - "mouse fantasma": o celular simula eventos de mouse a partir do toque e o
 *    "mouse" pode ficar parado em cima da mensagem para sempre;
 *  - "toque cancelado": o toque vira rolagem, o navegador manda `pointercancel`
 *    (e não `pointerup`), e o Sonner fica achando que o dedo ainda está lá.
 */
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Toaster } from "@/components/ui/sonner";
import { toast } from "@/lib/toast";

/** Liga ou desliga "este aparelho não tem mouse" (`(hover: none)`). */
function aparelhoSemMouse(semMouse: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((consulta: string) => ({
      matches: consulta.includes("hover: none") ? semMouse : false,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
}

const mensagem = () => document.querySelector<HTMLElement>("[data-sonner-toast]");
/**
 * Deixa o tempo falso passar, em passos de 100 ms, cada um dentro do `act` do
 * React. Em passos, e não de uma vez, porque o React só desenha o que mudou (e
 * o Sonner só arma o "sumir de vez" 200 ms depois) quando um `act` termina —
 * como no navegador de verdade, onde o desenho acontece entre um relógio e outro.
 */
async function passar(ms: number) {
  for (let restante = ms; restante > 0; restante -= 100) {
    await act(() => vi.advanceTimersByTimeAsync(Math.min(100, restante)));
  }
}

/** Dispara um evento de ponteiro na mensagem, como o navegador faria. */
function ponteiro(tipo: string, alvo: Element, id = 1) {
  act(() => {
    alvo.dispatchEvent(
      new PointerEvent(tipo, { bubbles: true, pointerId: id, pointerType: "touch" }),
    );
  });
}

function mouse(tipo: string, alvo: Element, relacionado: Element | null = document.body) {
  act(() => {
    alvo.dispatchEvent(new MouseEvent(tipo, { bubbles: true, relatedTarget: relacionado }));
  });
}

/**
 * Espera o tempo da mensagem (2,5 s + 0,2 s da saída) e para ANTES de a rede de
 * segurança agir (2,8 s depois de criada): se a mensagem sumiu até aqui, foi o
 * próprio Sonner que a fechou, e não o plano B. Sem isto, o plano B esconderia
 * um defeito da proteção contra o mouse fantasma.
 */
const passarAntesDaRedeDeSeguranca = () => passar(2740);

async function mostrar(tipo: "success" | "error" = "success") {
  await act(async () => {
    toast[tipo]("Salvo.");
  });
  // Dá o tempo de a mensagem entrar na tela (o Sonner a monta num efeito).
  await passar(50);
  const li = mensagem();
  expect(li).toBeTruthy();
  return li as HTMLElement;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  // O jsdom não tem estas duas; o Sonner chama `setPointerCapture` ao tocar.
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  aparelhoSemMouse(false);
  render(
    <>
      <p id="fora-da-lista">qualquer coisa da tela, fora das mensagens</p>
      <Toaster />
    </>,
  );
});

afterEach(() => {
  // Esvazia o Sonner entre os testes (ele guarda as mensagens fora do React).
  act(() => {
    toast.dismiss();
  });
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("sem tocar em nada", () => {
  it("sucesso some em 2,5 s", async () => {
    await mostrar("success");
    await passar(2000);
    expect(mensagem()).toBeTruthy();
    await passar(1000);
    expect(mensagem()).toBeNull();
  });

  it("erro fica 5 s", async () => {
    await mostrar("error");
    await passar(4000);
    expect(mensagem()).toBeTruthy();
    await passar(1500);
    expect(mensagem()).toBeNull();
  });
});

describe("com mouse (computador)", () => {
  it("mouse em cima pausa, como sempre foi", async () => {
    const li = await mostrar();
    mouse("mouseover", li);
    await passar(10_000);
    expect(mensagem()).toBeTruthy();
  });
});

describe("mouse fantasma (aparelho sem mouse)", () => {
  it("passar por cima não pausa: a mensagem some no tempo dela", async () => {
    aparelhoSemMouse(true);
    const li = await mostrar();
    mouse("mouseover", li);
    mouse("mousemove", li);
    await passarAntesDaRedeDeSeguranca();
    expect(mensagem()).toBeNull();
  });

  it("vale também quando a 'entrada' chega por um mouseout vindo de fora", async () => {
    // O React conta a entrada do mouse pelo `mouseout` do elemento de onde ele
    // saiu (alvo fora da lista, `relatedTarget` dentro dela).
    aparelhoSemMouse(true);
    const li = await mostrar();
    const fora = document.getElementById("fora-da-lista") as HTMLElement;
    mouse("mouseout", fora, li);
    await passarAntesDaRedeDeSeguranca();
    expect(mensagem()).toBeNull();
  });
});

describe("dedo na mensagem", () => {
  it("segurar o dedo pausa, e ao soltar ela some depois da duração", async () => {
    const li = await mostrar();
    ponteiro("pointerdown", li);
    await passar(10_000);
    expect(mensagem()).toBeTruthy();

    ponteiro("pointerup", li);
    await passar(3500);
    expect(mensagem()).toBeNull();
  });

  it("toque que vira rolagem (pointercancel) não trava a pausa", async () => {
    const li = await mostrar();
    ponteiro("pointerdown", li);
    ponteiro("pointercancel", li);
    await passar(3500);
    expect(mensagem()).toBeNull();
  });

  it("captura de ponteiro perdida sem pointerup também termina o toque", async () => {
    const li = await mostrar();
    ponteiro("pointerdown", li);
    ponteiro("lostpointercapture", li);
    await passar(3500);
    expect(mensagem()).toBeNull();
  });

  it("a trava não 'vaza' para a próxima mensagem", async () => {
    const primeira = await mostrar();
    ponteiro("pointerdown", primeira);
    ponteiro("pointercancel", primeira);
    await passar(3500);
    expect(mensagem()).toBeNull();

    await mostrar();
    await passar(3500);
    expect(mensagem()).toBeNull();
  });

  it("um toque que termina normalmente não dispara um 'soltar' a mais", async () => {
    const li = await mostrar();
    ponteiro("pointerdown", li);
    ponteiro("pointerup", li);
    // O navegador manda `lostpointercapture` logo depois de um `pointerup` normal.
    const soltos = vi.fn();
    document.addEventListener("pointerup", soltos);
    ponteiro("lostpointercapture", li);
    document.removeEventListener("pointerup", soltos);
    expect(soltos).not.toHaveBeenCalled();
  });
});

describe("rede de segurança (aparelho sem mouse)", () => {
  /** Alt+T faz o Sonner "expandir" as mensagens e não há como desfazer sem mouse. */
  function travarOSonner() {
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { altKey: true, code: "KeyT" }));
    });
  }

  it("some no máximo a duração depois, mesmo com o Sonner travado em pausa", async () => {
    aparelhoSemMouse(true);
    await mostrar();
    travarOSonner();

    // Prova de que o Sonner está mesmo travado (se não, o teste não prova nada).
    await passar(2000);
    expect(mensagem()).toBeTruthy();

    await passar(1500);
    expect(mensagem()).toBeNull();
  });

  it("conta a duração a partir do último toque solto, não da criação", async () => {
    aparelhoSemMouse(true);
    const li = await mostrar();
    travarOSonner();

    await passar(2000);
    ponteiro("pointerdown", li);
    await passar(2000); // dedo na tela: nada some
    expect(mensagem()).toBeTruthy();
    ponteiro("pointerup", li);

    await passar(2000); // só 2 s depois de soltar: ainda não
    expect(mensagem()).toBeTruthy();
    await passar(1500);
    expect(mensagem()).toBeNull();
  });

  it("no computador (com mouse) não interfere: mouse em cima segue pausando", async () => {
    aparelhoSemMouse(false);
    await mostrar();
    travarOSonner();
    await passar(10_000);
    expect(mensagem()).toBeTruthy();
  });
});
