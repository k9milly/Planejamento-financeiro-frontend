import { describe, expect, it } from "vitest";
import {
  descreverCiclo,
  lerDia,
  mesSeguinte,
  opcoesDeFatura,
  rotuloCurto,
} from "@/lib/dias-do-cartao";

describe("lerDia", () => {
  it("vazio é 'sem dia'; 1 a 31 é o número; o resto é inválido", () => {
    expect(lerDia("")).toBeNull();
    expect(lerDia("1")).toBe(1);
    expect(lerDia("31")).toBe(31);
    for (const ruim of ["0", "32", "1.5", "-1", "abc"]) expect(lerDia(ruim), ruim).toBeUndefined();
  });
});

describe("faturas", () => {
  it("o mês seguinte a dezembro é janeiro do ano que vem", () => {
    expect(mesSeguinte(new Date(2026, 11, 31))).toBe("2027-01");
    // Dia 31 não pode pular um mês (31/01 + 1 mês não é março).
    expect(mesSeguinte(new Date(2027, 0, 31))).toBe("2027-02");
  });

  it("as opções vão de dois anos atrás a dois anos à frente", () => {
    const opcoes = opcoesDeFatura(new Date(2026, 11, 26));
    expect(opcoes).toHaveLength(49);
    expect(opcoes[0]).toEqual({ valor: "2024-12", rotulo: "Dezembro de 2024" });
    expect(opcoes.at(-1)).toEqual({ valor: "2028-12", rotulo: "Dezembro de 2028" });
  });

  it("rótulos", () => {
    expect(rotuloCurto("2027-03")).toBe("mar/2027");
    expect(
      descreverCiclo({ id: null, vigenteDesde: null, diaVencimento: 2, diaFechamento: 25 }),
    ).toBe("Desde o início: fecha dia 25, vence dia 2");
  });
});
