import { describe, expect, it } from "vitest";
import { durationText, monthlyNeeded, monthsLeft, monthsToReach, project } from "./goal-plan";
import type { Goal } from "./goals-api";

const goal = (over: Partial<Goal>): Goal => ({ id: "1", name: "x", target_amount: 12000, current_amount: 0, pct_complete: 0, target_date: null, color: null, icon: null, is_archived: false, is_complete: false, created_at: "", ...over });

describe("metas", () => {
  it("conta meses cheios até a data, com piso de um", () => {
    expect(monthsLeft("2027-12-31", "2026-12-31")).toBe(12);
    expect(monthsLeft("2027-03-10", "2026-12-31")).toBe(2);
    expect(monthsLeft("2027-01-05", "2026-12-31")).toBe(1);
    expect(monthsLeft("2026-12-30", "2026-12-31")).toBe(0);
  });
  it("divide o que falta pelos meses restantes", () => {
    expect(monthlyNeeded(goal({ target_date: "2027-12-31", current_amount: 6000 }), "2026-12-31")).toBe(500);
    expect(monthlyNeeded(goal({}), "2026-12-31")).toBeNull();
    expect(monthlyNeeded(goal({ target_date: "2026-01-01" }), "2026-12-31")).toBeNull();
  });
});

describe("simulador", () => {
  it("sem juros, é só a soma dos aportes", () => {
    expect(project(1000, 100, 0, 2)).toEqual([1000, 2200, 3400]);
    expect(monthsToReach(1000, 100, 0, 1500)).toBe(5);
  });
  it("rende a taxa anual em doze meses", () => {
    expect(project(1000, 0, 0.06, 1)[1]).toBeCloseTo(1060, 6);
  });
  it("não chega quando não há dinheiro entrando", () => expect(monthsToReach(0, 0, 0.06, 1000)).toBeNull());
  it("escreve o prazo por extenso", () => {
    expect(durationText(12)).toBe("1 ano");
    expect(durationText(25)).toBe("2 anos e 1 mês");
    expect(durationText(0)).toBe("agora");
  });
});
