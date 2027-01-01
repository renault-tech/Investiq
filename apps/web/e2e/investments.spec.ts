import { test, expect } from "@playwright/test";
import { registerAndLogin, createPortfolio, addPosition } from "./helpers";

test("create a portfolio, add a position with an initial buy, see it in the positions table", async ({ page }) => {
  await registerAndLogin(page);
  await createPortfolio(page, "Carteira E2E");
  await expect(page.getByText("Carteira E2E").first()).toBeVisible({ timeout: 10_000 });

  await addPosition(page, { ticker: "VALE3", quantity: "10", price: "60" });

  const row = page.locator("table tbody tr", { hasText: "VALE3" });
  await expect(row).toBeVisible({ timeout: 10_000 });
  // avg_cost is derived purely from the transaction (no live market price
  // needed) — the R$60 unit price paid should show up as-is.
  await expect(row.getByText("R$ 60,00").first()).toBeVisible({ timeout: 10_000 });
});

test("onboarding checklist step flips to done after creating a portfolio", async ({ page }) => {
  await registerAndLogin(page);
  await expect(page.getByRole("heading", { name: "Primeiros passos" })).toBeVisible();

  await createPortfolio(page, "Carteira Onboarding");
  await expect(page.getByText("Carteira Onboarding").first()).toBeVisible({ timeout: 10_000 });

  // "Criar uma carteira" step should now render struck-through (done) rather
  // than as a link — the checklist itself only renders on /overview.
  await page.goto("/overview");
  const doneStep = page.locator("li", { hasText: "Criar uma carteira" });
  await expect(doneStep.locator("span.line-through")).toBeVisible({ timeout: 10_000 });
});

test("na venda e no provento a taxa é descontada do total mostrado", async ({ page }) => {
  await registerAndLogin(page);
  await createPortfolio(page, "Carteira Taxas");
  await expect(page.getByText("Carteira Taxas").first()).toBeVisible({ timeout: 10_000 });
  await addPosition(page, { ticker: "VALE3", quantity: "10", price: "60" });

  await page.getByRole("button", { name: /^Opções de VALE3/ }).click();
  await page.getByRole("menuitem", { name: "Lançar movimentação" }).click();
  const dialog = page.getByRole("dialog");
  for (const [type, total] of [["Venda", "346,00"], ["Provento", "346,00"], ["Compra", "354,00"]]) {
    await dialog.getByText(type, { exact: true }).click();
    await dialog.getByLabel("Quantidade").fill("5");
    await dialog.getByLabel(/^(Preço|Valor por unidade)/).fill("70");
    await dialog.getByLabel(/^Taxas/).fill("4");
    await expect(dialog.getByText(`Total R$ ${total}`)).toBeVisible();
  }
});
