/**
 * Testes do relógio da barra de tempo (seção 25 da spec).
 *
 * O ponto central: a barra tem que PARAR sempre que o tempo da mensagem para
 * (mouse em cima, ponteiro pressionado, aba escondida) — senão ela chegaria a
 * zero com a mensagem ainda na tela. Aqui o relógio é falso (`vi.useFakeTimers`):
 * o teste "avança" o tempo sem esperar de verdade.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { acompanharToast, criarCronometro } from "@/lib/toast-tempo";

describe("criarCronometro", () => {
  it("diminui enquanto corre e chega a zero", () => {
    const c = criarCronometro(1000);
    c.iniciar(0);
    expect(c.fracaoRestante(0)).toBe(1);
    expect(c.fracaoRestante(250)).toBe(0.75);
    expect(c.fracaoRestante(1000)).toBe(0);
    expect(c.fracaoRestante(5000)).toBe(0);
  });

  it("congela quando pausado e continua de onde parou", () => {
    const c = criarCronometro(1000);
    c.iniciar(0);
    c.pausar(500);
    expect(c.fracaoRestante(500)).toBe(0.5);
    expect(c.fracaoRestante(9999)).toBe(0.5);
    c.iniciar(10_000);
    expect(c.fracaoRestante(10_250)).toBe(0.25);
  });

  it("pausar ou iniciar duas vezes seguidas não conta o tempo em dobro", () => {
    const c = criarCronometro(1000);
    c.iniciar(0);
    c.iniciar(200);
    c.pausar(400);
    c.pausar(900);
    expect(c.fracaoRestante(900)).toBe(0.6);
  });
});

describe("acompanharToast", () => {
  let lista: HTMLElement;
  let toast: HTMLElement;
  let desenhos: number[];
  let parar: () => void;

  const ultima = () => desenhos[desenhos.length - 1] as number;
  /** Deixa passar o tempo falso e os avisos do `MutationObserver`. */
  const passar = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  /** A barra redesenha a cada quadro (~16 ms), então confere com essa folga. */
  const quase = (valor: number) => expect(Math.abs(ultima() - valor)).toBeLessThan(0.01);

  function montar(expandida = false) {
    lista = document.createElement("ol");
    lista.setAttribute("data-sonner-toaster", "");
    toast = document.createElement("li");
    toast.setAttribute("data-sonner-toast", "");
    toast.setAttribute("data-expanded", String(expandida));
    lista.append(toast);
    document.body.append(lista);
    desenhos = [];
    parar = acompanharToast({ duracao: 2500, toast, lista, desenhar: (f) => desenhos.push(f) });
  }

  function esconderAba(escondida: boolean) {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => escondida });
    document.dispatchEvent(new Event("visibilitychange"));
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
  });

  afterEach(() => {
    parar?.();
    lista?.remove();
    esconderAba(false);
    vi.useRealTimers();
  });

  it("começa cheia, diminui com o tempo e chega a zero no fim da duração", async () => {
    montar();
    expect(ultima()).toBe(1);

    await passar(1000);
    quase(0.6);

    // Chega ao fim da duração; um quadro depois, a barra está vazia e para.
    await passar(1500 + 50);
    expect(ultima()).toBe(0);
  });

  it("para com o mouse em cima (data-expanded) e continua quando ele sai", async () => {
    montar();
    await passar(1000);
    quase(0.6);

    toast.setAttribute("data-expanded", "true");
    await passar(10_000);
    quase(0.6);

    toast.setAttribute("data-expanded", "false");
    await passar(500);
    quase(0.4);
  });

  it("para com o ponteiro pressionado (toque no celular) e continua ao soltar", async () => {
    montar();
    await passar(1000);

    toast.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await passar(10_000);
    quase(0.6);

    toast.dispatchEvent(new Event("pointerup", { bubbles: true }));
    await passar(500);
    quase(0.4);
  });

  it.each(["pointercancel", "lostpointercapture"])(
    "toque tomado pelo navegador (%s) também solta a barra, igual ao pointerup",
    async (tipo) => {
      montar();
      await passar(1000);

      toast.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      await passar(10_000);
      quase(0.6);

      // O navegador manda isto, e não `pointerup`, quando o toque vira rolagem.
      toast.dispatchEvent(new Event(tipo, { bubbles: true }));
      await passar(500);
      quase(0.4);
    },
  );

  it("para com a aba escondida e continua quando ela volta", async () => {
    montar();
    await passar(1000);

    esconderAba(true);
    await passar(10_000);
    quase(0.6);

    esconderAba(false);
    await passar(500);
    quase(0.4);
  });

  it("se já nasce com o mouse em cima, nem começa a diminuir", async () => {
    montar(true);
    await passar(3000);
    expect(ultima()).toBe(1);
  });

  it("depois de desfeita, não desenha mais nada", async () => {
    montar();
    await passar(500);
    parar();
    const quantos = desenhos.length;

    await passar(2000);
    expect(desenhos.length).toBe(quantos);
  });
});
