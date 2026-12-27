/**
 * Tela dos filtros de Lançamentos (seção 23 da spec): o que a pessoa vê e
 * consegue fazer, sem servidor. As regras de conta (o que vira parâmetro da
 * API, quantos filtros há) estão em `filtros-lancamentos.test.ts`.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { CamposDeFiltros, PainelDeFiltros } from "@/components/finance/FiltrosDeLancamentos";
import type { Categoria, Conta } from "@/lib/finance-data";
import { FILTROS_VAZIOS, type FiltrosDaTela } from "@/lib/filtros-lancamentos";

const categorias: Categoria[] = [
  { id: "1", nome: "Mercado", cor: "#0a0", ativa: true },
  { id: "2", nome: "Lazer", cor: "#00a", ativa: true },
];
const contas: Conta[] = [
  { id: "10", nome: "Nubank", cor: "#80f", tipo: "corrente", diaFechamentoFatura: null },
  {
    id: "11",
    nome: "Mercado Pago",
    cor: "#09f",
    tipo: "cartao_credito",
    diaFechamentoFatura: null,
    diaVencimentoFatura: 10,
  },
];

/** Guarda o estado como a tela de verdade faz (os componentes são controlados). */
function Campos({ inicial = FILTROS_VAZIOS }: { inicial?: FiltrosDaTela }) {
  const [filtros, setFiltros] = useState(inicial);
  return (
    <CamposDeFiltros
      modo="linha"
      filtros={filtros}
      aoMudar={(p) => setFiltros((f) => ({ ...f, ...p }))}
      categorias={categorias}
      contas={contas}
    />
  );
}

function Painel({ inicial = FILTROS_VAZIOS, aoLimpar = () => {} }) {
  const [filtros, setFiltros] = useState(inicial);
  return (
    <PainelDeFiltros
      filtros={filtros}
      aoMudar={(p) => setFiltros((f) => ({ ...f, ...p }))}
      aoLimpar={aoLimpar}
      categorias={categorias}
      contas={contas}
    />
  );
}

const opcoesDe = (rotulo: string) =>
  within(screen.getByLabelText(rotulo))
    .getAllByRole("option")
    .map((o) => o.textContent);

describe("seletores", () => {
  it("forma de pagamento: Todas, Pix, Crédito, Débito, Dinheiro e Não informado", () => {
    render(<Campos />);
    expect(opcoesDe("Forma de pagamento")).toEqual([
      "Todas as formas",
      "Pix",
      "Crédito",
      "Débito",
      "Dinheiro",
      "Não informado",
    ]);
  });

  it("conta ou cartão: lista as contas e os cartões, e marca o que é cartão", () => {
    render(<Campos />);
    expect(opcoesDe("Conta ou cartão")).toEqual([
      "Todas as contas e cartões",
      "Nubank",
      "Mercado Pago (cartão)",
    ]);
  });

  it("'Só parceladas' liga e desliga", () => {
    render(<Campos />);
    const chave = screen.getByRole("switch", { name: "Só parceladas" });
    expect(chave.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(chave);
    expect(chave.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(chave);
    expect(chave.getAttribute("aria-checked")).toBe("false");
  });
});

describe("tipo travado pela forma de pagamento", () => {
  it("sem forma escolhida, o tipo é livre e não há aviso", () => {
    render(<Campos />);
    expect((screen.getByLabelText("Tipo") as HTMLSelectElement).disabled).toBe(false);
    expect(screen.queryByText(/só saída tem forma de pagamento/i)).toBeNull();
  });

  it("escolher uma forma põe o tipo em Saída, trava, e mostra o motivo", () => {
    render(<Campos inicial={{ ...FILTROS_VAZIOS, tipo: "entrada" }} />);
    const tipo = screen.getByLabelText("Tipo") as HTMLSelectElement;
    expect(tipo.value).toBe("entrada");

    fireEvent.change(screen.getByLabelText("Forma de pagamento"), { target: { value: "pix" } });

    expect(tipo.value).toBe("saida");
    expect(tipo.disabled).toBe(true);
    expect(screen.getByText(/só saída tem forma de pagamento/i)).toBeTruthy();
    // O motivo está ligado ao seletor, para o leitor de tela anunciar.
    expect(tipo.getAttribute("aria-describedby")).toBe(
      screen.getByText(/só saída tem forma de pagamento/i).id,
    );
  });

  it("desfazer a forma destrava, e o tipo escolhido antes volta", () => {
    render(<Campos inicial={{ ...FILTROS_VAZIOS, tipo: "entrada" }} />);
    const forma = screen.getByLabelText("Forma de pagamento");
    fireEvent.change(forma, { target: { value: "nao_informado" } });
    fireEvent.change(forma, { target: { value: "todas" } });

    const tipo = screen.getByLabelText("Tipo") as HTMLSelectElement;
    expect(tipo.disabled).toBe(false);
    expect(tipo.value).toBe("entrada");
    expect(screen.queryByText(/só saída tem forma de pagamento/i)).toBeNull();
  });
});

describe("faixa de valor", () => {
  it("mínimo maior que o máximo mostra o aviso", () => {
    render(<Campos />);
    fireEvent.change(screen.getByLabelText("Valor mínimo"), { target: { value: "100" } });
    expect(screen.queryByRole("alert")).toBeNull();

    fireEvent.change(screen.getByLabelText("Valor máximo"), { target: { value: "50" } });
    expect(screen.getByRole("alert").textContent).toBe("O valor mínimo é maior que o máximo.");

    fireEvent.change(screen.getByLabelText("Valor máximo"), { target: { value: "150" } });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("texto que não é número mostra o aviso", () => {
    render(<Campos />);
    fireEvent.change(screen.getByLabelText("Valor mínimo"), { target: { value: "abc" } });
    expect(screen.getByRole("alert").textContent).toMatch(/só números/i);
  });

  it("digitar não recria o campo (senão o teclado perde o foco a cada letra)", () => {
    render(<Campos />);
    const campo = screen.getByLabelText("Valor mínimo");
    fireEvent.change(campo, { target: { value: "1" } });
    fireEvent.change(campo, { target: { value: "15" } });
    expect(screen.getByLabelText("Valor mínimo")).toBe(campo);
    expect((campo as HTMLInputElement).value).toBe("15");
  });
});

describe("painel do celular", () => {
  it("o botão diz só 'Filtros' quando não há filtro ligado", () => {
    render(<Painel />);
    expect(screen.getByRole("button", { name: "Filtros" })).toBeTruthy();
  });

  it("o botão mostra quantos filtros estão ligados: 'Filtros · 2'", () => {
    render(<Painel inicial={{ ...FILTROS_VAZIOS, categoriaId: "1", soParceladas: true }} />);
    expect(screen.getByRole("button", { name: "Filtros · 2" })).toBeTruthy();
  });

  it("abre de baixo com os filtros, rótulos visíveis e 'Limpar filtros'", () => {
    render(<Painel inicial={{ ...FILTROS_VAZIOS, contaId: "10" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Filtros · 1" }));

    const painel = screen.getByRole("dialog");
    expect(within(painel).getByText("Forma de pagamento")).toBeTruthy();
    expect(within(painel).getByText("Conta ou cartão")).toBeTruthy();
    expect(within(painel).getByRole("button", { name: "Limpar filtros" })).toBeTruthy();
  });

  it("'Limpar filtros' avisa a tela para zerar tudo", () => {
    const aoLimpar = vi.fn();
    render(<Painel inicial={{ ...FILTROS_VAZIOS, contaId: "10" }} aoLimpar={aoLimpar} />);
    fireEvent.click(screen.getByRole("button", { name: "Filtros · 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(aoLimpar).toHaveBeenCalledTimes(1);
  });

  it("'Limpar filtros' fica desligado quando não há o que limpar", () => {
    render(<Painel />);
    fireEvent.click(screen.getByRole("button", { name: "Filtros" }));
    expect(
      (screen.getByRole("button", { name: "Limpar filtros" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("escolher uma forma no painel conta como um filtro só (não dois)", () => {
    render(<Painel />);
    fireEvent.click(screen.getByRole("button", { name: "Filtros" }));
    const painel = screen.getByRole("dialog");
    fireEvent.change(within(painel).getByLabelText("Forma de pagamento"), {
      target: { value: "credito" },
    });
    fireEvent.click(within(painel).getByRole("button", { name: "Ver resultados" }));

    expect(screen.getByRole("button", { name: "Filtros · 1" })).toBeTruthy();
  });
});
