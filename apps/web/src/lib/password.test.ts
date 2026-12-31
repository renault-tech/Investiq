import { expect, it } from "vitest";
import { passwordProblem } from "./password";

it("recusa senhas curtas, óbvias ou com o e-mail", () => {
  for (const bad of ["1234567", "12345678", "aaaaaaaaa", "Senha123", "marina2024x"]) {
    expect(passwordProblem(bad, "marina@exemplo.com")).not.toBeNull();
  }
  expect(passwordProblem("quatro palavras bem soltas", "marina@exemplo.com")).toBeNull();
});
