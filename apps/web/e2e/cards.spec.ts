/** Cartões: o ciclo que mais importa, da compra ao pagamento da fatura, e o
 * que a tela mostra antes de haver qualquer compra. */
import { test, expect, Page } from "@playwright/test";
import { addExpense, registerAndLogin } from "./helpers";

async function criarCartao(page: Page, { nome, limite }: { nome: string; limite?: string }) {
  await page.getByRole("button", { name: "Novo cartão" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Novo cartão" });
  await dialog.getByLabel("Apelido").fill(nome);
  if (limite) await dialog.getByLabel("Limite (R$)").fill(limite);
  await dialog.getByRole("button", { name: /^(Salvar|Criar cartão|Cadastrar)$/ }).click();
  await expect(dialog).not.toBeVisible({ timeout: 10_000 });
}

test("cartão novo aparece sem fatura e com o limite inteiro livre", async ({ page }) => {
  await registerAndLogin(page);
  await page.goto("/finances/cards");
  await criarCartao(page, { nome: "Cartão E2E", limite: "5000" });

  const card = page.getByRole("button", { name: /^Cartão Cartão E2E/ });
  await expect(card.getByText("Nenhuma compra na fatura aberta")).toBeVisible({ timeout: 10_000 });
  await expect(card.getByText(/5\.000,00 de limite livre/)).toBeVisible();
});

test("cartão sem limite informado não inventa limite livre", async ({ page }) => {
  await registerAndLogin(page);
  await page.goto("/finances/cards");
  await criarCartao(page, { nome: "Sem Limite E2E" });

  const card = page.getByRole("button", { name: /^Cartão Sem Limite E2E/ });
  await expect(card.getByText("Nenhuma compra na fatura aberta")).toBeVisible({ timeout: 10_000 });
  await expect(card.getByText(/limite livre/)).toHaveCount(0);
});

test("compra parcelada reserva o limite inteiro e entra na fatura só com a parcela", async ({ page }) => {
  await registerAndLogin(page);
  await page.goto("/finances/cards");
  await criarCartao(page, { nome: "Parcelado E2E", limite: "3000" });

  // Lançada a partir da fatura: o formulário já abre com o cartão escolhido.
  await page.getByRole("button", { name: /Compra/ }).first().click();
  const dialog = page.getByRole("dialog", { name: "Nova transação" });
  await expect(dialog.getByLabel("Pago com")).toContainText("Parcelado E2E");
  await dialog.getByLabel("Valor (R$)").fill("900");
  await dialog.getByLabel("Descrição").fill("Geladeira");
  await dialog.getByRole("button", { name: "Parcelado", exact: true }).click();
  await dialog.getByLabel("Parcelas").fill("3");
  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(dialog).not.toBeVisible({ timeout: 10_000 });

  const card = page.getByRole("button", { name: /^Cartão Parcelado E2E/ });
  await expect(card.getByText("R$ 300,00")).toBeVisible({ timeout: 10_000 });
  await expect(card.getByText(/2\.100,00 de limite livre/)).toBeVisible();
});

test("gasto na conta não aparece no cartão", async ({ page }) => {
  await registerAndLogin(page);
  await page.goto("/finances/cards");
  await criarCartao(page, { nome: "Isolado E2E", limite: "1000" });
  await addExpense(page, "80", "Padaria no débito");

  const card = page.getByRole("button", { name: /^Cartão Isolado E2E/ });
  await expect(card.getByText(/1\.000,00 de limite livre/)).toBeVisible();
});

test("importar fatura abre com a escolha do arquivo", async ({ page }) => {
  await registerAndLogin(page);
  await page.goto("/finances/cards");
  await criarCartao(page, { nome: "Upload E2E" });

  await page.getByRole("button", { name: "Importar fatura" }).click();
  await expect(page.getByRole("dialog", { name: "Importar fatura" }).getByText(/Solte o PDF ou CSV aqui/)).toBeVisible();
});
