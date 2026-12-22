/**
 * Testes das mensagens (seção 25 da spec): duração por tipo e a barra de tempo.
 *
 * O `sonner` de verdade é trocado por um de mentira que só anota com o que foi
 * chamado — assim o teste confere "qual duração o app pediu", sem esperar 5
 * segundos de verdade.
 */
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sonner = vi.hoisted(() => {
  const falso = () => vi.fn((_mensagem?: unknown, _opcoes?: unknown) => 1);
  return Object.assign(falso(), {
    success: falso(),
    error: falso(),
    warning: falso(),
    info: falso(),
    dismiss: vi.fn(),
  });
});
vi.mock("sonner", () => ({ toast: sonner }));

import { DURACAO_DO_TOAST, toast } from "@/lib/toast";

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("duração por tipo", () => {
  it("sucesso some em 2,5 s", () => {
    toast.success("Salvo.");
    expect(sonner.success).toHaveBeenCalledWith(expect.anything(), { duration: 2500 });
  });

  it("informação some em 2,5 s", () => {
    toast.info("Dica.");
    expect(sonner.info).toHaveBeenCalledWith(expect.anything(), { duration: 2500 });
  });

  it("erro fica 5 s (precisa ser lido)", () => {
    toast.error("Não foi possível salvar.");
    expect(sonner.error).toHaveBeenCalledWith(expect.anything(), { duration: 5000 });
  });

  it("aviso fica 5 s", () => {
    toast.warning("Atenção.");
    expect(sonner.warning).toHaveBeenCalledWith(expect.anything(), { duration: 5000 });
  });

  it("mensagem neutra é tratada como informação (2,5 s)", () => {
    toast("Olá.");
    expect(sonner).toHaveBeenCalledWith(expect.anything(), { duration: 2500 });
  });

  it("as durações ficam definidas num lugar só", () => {
    expect(DURACAO_DO_TOAST).toEqual({ success: 2500, info: 2500, error: 5000, warning: 5000 });
  });

  it("uma duração passada na chamada vence o padrão do tipo", () => {
    toast.error("Curto.", { duration: 1000 });
    expect(sonner.error).toHaveBeenCalledWith(expect.anything(), { duration: 1000 });
  });

  it("mantém as outras opções da chamada (ex.: description)", () => {
    toast.success("Salvo.", { description: "Detalhe" });
    expect(sonner.success).toHaveBeenCalledWith(expect.anything(), {
      description: "Detalhe",
      duration: 2500,
    });
  });
});

describe("conteúdo da mensagem", () => {
  /** Desenha o que o app entregou ao Sonner, dentro de uma "mensagem" no formato do Sonner. */
  function desenharUltimoSucesso() {
    const mensagem = sonner.success.mock.calls[0]?.[0] as ReactNode;
    return render(
      <ol data-sonner-toaster="">
        <li data-sonner-toast="" data-type="success" data-expanded="false">
          {mensagem}
        </li>
      </ol>,
    );
  }

  it("mostra o texto e uma barra de tempo escondida dos leitores de tela", () => {
    toast.success("Salvo.");
    const { container, getByText } = desenharUltimoSucesso();

    expect(getByText("Salvo.")).toBeTruthy();
    const barra = container.querySelector(".barra-toast");
    expect(barra).toBeTruthy();
    expect(barra?.getAttribute("aria-hidden")).toBe("true");
  });

  it("a barra começa cheia", () => {
    toast.success("Salvo.");
    const { container } = desenharUltimoSucesso();

    const barra = container.querySelector<HTMLElement>(".barra-toast");
    expect(barra?.style.getPropertyValue("--barra-toast-fracao")).toBe("1");
  });

  it("com 'reduzir movimento' ligado, a barra não é animada", () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({ matches: true })),
    );
    toast.success("Salvo.");
    const { container } = desenharUltimoSucesso();

    const barra = container.querySelector<HTMLElement>(".barra-toast");
    expect(barra?.style.getPropertyValue("--barra-toast-fracao")).toBe("");
  });

  it("mensagem que não some sozinha (duração infinita) não tem barra", () => {
    toast.success("Fica até fechar.", { duration: Infinity });
    const { container } = desenharUltimoSucesso();

    expect(container.querySelector(".barra-toast")).toBeNull();
  });
});
