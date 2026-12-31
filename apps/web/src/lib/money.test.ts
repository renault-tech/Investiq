import { describe, expect, it } from "vitest";
import { evaluateAmount, formatBRL } from "./money";
import { addMonths, monthLabel, parseBRDate } from "./dates";

describe("evaluateAmount", () => {
  it.each([
    ["1.234,56", 1234.56], ["1234,5", 1234.5], ["15.6", 15.6], ["R$ 50", 50],
    ["120+35,50", 155.5], ["300/3", 100], ["89,90*2", 179.8], ["100-20+5", 85],
    ["10+2*3", 16], ["2x15", 30], ["10/3", 3.33],
  ])("%s = %d", (raw, expected) => expect(evaluateAmount(raw)).toBe(expected));
  it.each(["", "+", "10+", "5//2", "10/0", "abc"])("%j não é valor", (raw) => expect(evaluateAmount(raw)).toBeNull());
});

it("formata sem espaço inquebrável", () => expect(formatBRL(1234.5)).toBe("R$ 1.234,50"));

describe("datas", () => {
  it("aceita as formas que se digita de verdade", () => {
    expect(parseBRDate("05/01/2027")).toBe("2027-01-05");
    expect(parseBRDate("5/1/27")).toBe("2027-01-05");
    expect(parseBRDate("05012027")).toBe("2027-01-05");
    expect(parseBRDate("5/1")).toBe(`${new Date().getFullYear()}-01-05`);
  });
  it("recusa o que não existe", () => {
    expect(parseBRDate("31/02/2027")).toBeNull();
    expect(parseBRDate("x")).toBeNull();
  });
  it("atravessa o ano", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2027-01", -2)).toBe("2026-11");
    expect(monthLabel("2020-03")).toBe("março de 2020");
  });
});
