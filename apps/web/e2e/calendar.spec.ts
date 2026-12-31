import { test, expect } from "@playwright/test";
import { addExpense, registerAndLogin, dismissTourIfPresent } from "./helpers";

test("calendário mostra o lançamento no dia e no painel ao lado", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await registerAndLogin(page);
  await page.goto("/finances/calendario");
  await dismissTourIfPresent(page);

  // Sem lançamentos: grade montada e nada em atraso.
  const grid = page.getByRole("grid");
  await expect(grid).toBeVisible();
  await expect(page.getByText("nenhuma conta vencida")).toBeVisible();

  await addExpense(page, "250", "Conta do calendário");

  // Lançado hoje: aparece na célula de hoje (selecionada por padrão) e no painel do dia.
  await expect(grid.getByText("Conta do calendário")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("R$ 250,00").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Editar Conta do calendário" })).toBeVisible();
});
