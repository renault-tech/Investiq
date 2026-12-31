import { test, expect } from "@playwright/test";
import { addPosition, createPortfolio, dismissTourIfPresent, registerAndLogin } from "./helpers";

test("gerar o relatório baixa o arquivo e guarda na lista", async ({ page }) => {
  await registerAndLogin(page);
  await page.goto("/reports");
  await dismissTourIfPresent(page);

  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 60_000 }),
    page.getByRole("button", { name: "Gerar relatório" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^relatorio-completo-\d{4}-\d{2}\.pdf$/);
  await expect(page.getByText("Nenhum arquivo ainda")).not.toBeVisible({ timeout: 15_000 });
});

test("desligar uma parte muda o que o resumo promete", async ({ page }) => {
  await registerAndLogin(page);
  await page.goto("/reports");
  await dismissTourIfPresent(page);

  // Uma carteira pode ser de outra pessoa e não deve constar do documento.
  await expect(page.getByText(/resultado por carteira/)).toBeVisible();
  await page.getByRole("switch", { name: /Investimentos/ }).click();
  await expect(page.getByText(/resultado por carteira/)).not.toBeVisible();

  await page.getByRole("switch", { name: /Finanças/ }).click();
  await expect(page.getByText("Escolha Finanças ou Investimentos.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Gerar relatório" })).toBeDisabled();
});

test("exportar a partir de Finanças já vem sem investimentos", async ({ page }) => {
  await registerAndLogin(page);
  await page.goto("/finances");
  await dismissTourIfPresent(page);

  await page.getByRole("button", { name: "Exportar" }).click();
  await page.getByRole("menuitem", { name: /Exportar relatório/ }).click();
  const dialog = page.getByRole("dialog", { name: "Exportar relatório" });
  await expect(dialog.getByRole("switch", { name: /Finanças/ })).toBeChecked();
  await expect(dialog.getByRole("switch", { name: /Investimentos/ })).not.toBeChecked();
});

test("a tabela de posições mostra quantidade no padrão brasileiro", async ({ page }) => {
  await registerAndLogin(page);
  await createPortfolio(page, "Padrão BR");
  // 15,6 cotas: era exibido "15.6000" e lido como quinze mil e seiscentos.
  await addPosition(page, { ticker: "TESTE3", quantity: "15,6", price: "10" });

  const row = page.locator("table tbody tr", { hasText: "TESTE3" });
  await expect(row).toBeVisible({ timeout: 15_000 });
  await expect(row).toContainText("15,6");
  await expect(row).not.toContainText("15.6");
});
