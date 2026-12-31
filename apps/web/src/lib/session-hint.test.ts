import { describe, expect, it } from "vitest";
import { safeNext } from "./session-hint";

describe("safeNext", () => {
  it("volta para a tela onde a sessão venceu", () => {
    expect(safeNext("/finances/cards?mes=2026-12")).toBe("/finances/cards?mes=2026-12");
  });
  it("não sai do site nem volta para o login", () => {
    for (const bad of [null, "", "https://x.com", "//x.com", "/\\x.com", "javascript:alert(1)", "/login?next=/a"]) {
      expect(safeNext(bad)).toBe("/overview");
    }
  });
});
