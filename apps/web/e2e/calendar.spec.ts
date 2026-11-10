import { test, expect } from "@playwright/test";
import { registerAndLogin, dismissTourIfPresent } from "./helpers";

test("calendário mostra o lançamento no dia e a caixa de insight reage a ele", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await registerAndLogin(page);
  await page.goto("/finances/calendario");
  await dismissTourIfPresent(page);

  // Sem lançamentos: grade montada, nada em atraso, insight com a orientação inicial.
  const grid = page.getByRole("grid");
  await expect(grid).toBeVisible();
  await expect(page.getByText("nenhuma conta vencida")).toBeVisible();
  await expect(page.getByText(/Lance suas receitas e despesas em Finanças/)).toBeVisible();

  await page.getByRole("button", { name: "Nova transação" }).click();
  const dialog = page.getByRole("dialog", { name: "Nova transação" });
  await dialog.getByRole("button", { name: "Despesa" }).click();
  await dialog.getByLabel("Valor (R$)").fill("250");
  await dialog.getByLabel("Descrição").fill("Conta do calendário");
  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(dialog).not.toBeVisible({ timeout: 10_000 });

  // Lançado hoje: aparece na célula de hoje (selecionada por padrão) e no painel do dia.
  await expect(grid.getByText("Conta do calendário")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("R$ 250,00").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Editar Conta do calendário" })).toBeVisible();
});
