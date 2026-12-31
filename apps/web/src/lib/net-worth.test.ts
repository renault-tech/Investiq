import { describe, expect, it } from "vitest";
import { mergeSeries, periodGain } from "./net-worth";

const p = (date: string, total_value: number, total_invested: number) => ({ date, total_value, total_invested });

describe("mergeSeries", () => {
  it("mantém o último valor de uma carteira nos dias em que só a outra tem registro", () => {
    const r = mergeSeries([[p("2026-01-01", 100, 100), p("2026-01-03", 120, 100)], [p("2026-01-02", 50, 50)]]);
    expect(r).toEqual([
      { date: "2026-01-01", value: 100, invested: 100 },
      { date: "2026-01-02", value: 150, invested: 150 },
      { date: "2026-01-03", value: 170, invested: 150 },
    ]);
  });
});

describe("periodGain", () => {
  it("aporte não conta como rendimento", () => {
    expect(periodGain([{ date: "a", value: 1000, invested: 1000 }, { date: "b", value: 2000, invested: 2000 }])).toEqual({ amount: 0, rate: 0 });
    expect(periodGain([{ date: "a", value: 1000, invested: 900 }, { date: "b", value: 2150, invested: 1900 }])).toEqual({ amount: 150, rate: 0.075 });
  });
  it("sem dois pontos não há período", () => {
    expect(periodGain([{ date: "a", value: 1, invested: 1 }])).toBeNull();
  });
});
