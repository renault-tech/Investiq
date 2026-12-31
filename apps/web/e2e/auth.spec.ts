import { test, expect } from "@playwright/test";
import { registerAndLogin, uniqueEmail } from "./helpers";

test("register redirects to /overview and shows the onboarding checklist", async ({ page }) => {
  await registerAndLogin(page, { fullName: "Playwright Test" });

  await expect(page.getByRole("heading", { name: "Primeiros passos" })).toBeVisible();

  await page.goto("/investments");
  await expect(page.getByText("Nenhuma carteira ainda")).toBeVisible();
});

test("logging out and back in with the same credentials works", async ({ page }) => {
  const email = uniqueEmail();
  const password = "SenhaSegura123!";

  await page.goto("/register");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page).toHaveURL(/\/overview/, { timeout: 15_000 });

  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/overview/, { timeout: 15_000 });
});

test("wrong password shows an error and stays on the login page", async ({ page }) => {
  const email = uniqueEmail();
  await page.goto("/register");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill("SenhaCorreta123!");
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page).toHaveURL(/\/overview/, { timeout: 15_000 });

  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill("SenhaErrada999!");
  await page.getByRole("button", { name: "Entrar" }).click();

  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("alert").filter({ hasText: "E-mail ou senha incorretos." })).toBeVisible({ timeout: 10_000 });
});

test("quem não entrou e abre uma tela interna volta para ela depois do login", async ({ page }) => {
  const { email } = await registerAndLogin(page);
  await page.context().clearCookies();
  await page.goto("/finances/cards");
  await expect(page).toHaveURL(/\/login\?next=%2Ffinances%2Fcards/, { timeout: 15_000 });

  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill("SenhaSegura123!");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/finances\/cards$/, { timeout: 15_000 });
});
