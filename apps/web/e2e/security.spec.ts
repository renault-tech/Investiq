/** O que protege a conta, do jeito que a pessoa usa: ligar a segunda etapa,
 * entrar com o código, e apagar tudo. */
import { createHmac } from "node:crypto";
import { test, expect } from "@playwright/test";
import { registerAndLogin } from "./helpers";

const SENHA = "SenhaSegura123!";

/** O mesmo cálculo do aplicativo autenticador (RFC 6238). */
function totp(secret: string, step = 0): string {
  const bits = [...secret.replace(/[\s=]/g, "").toUpperCase()].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + step));
  const hash = createHmac("sha1", key).update(counter).digest();
  const at = hash[hash.length - 1] & 15;
  return String((hash.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

test("com a verificação ligada, só a senha não entra", async ({ page }) => {
  const { email } = await registerAndLogin(page);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Ativar" }).click();

  const senha = page.getByRole("dialog", { name: "Verificação em duas etapas" });
  await senha.getByLabel("Senha", { exact: true }).fill(SENHA);
  await senha.getByRole("button", { name: "Continuar" }).click();

  const codigo = page.getByRole("dialog", { name: "Leia o código com o aplicativo" });
  await expect(codigo).toBeVisible();
  const secret = (await codigo.innerText()).match(/(?:[A-Z2-7]{4} ?){8}/)?.[0] ?? "";
  expect(secret, "a chave para digitar à mão precisa aparecer").toBeTruthy();
  await codigo.getByLabel("Código que apareceu").fill(totp(secret));
  await codigo.getByRole("button", { name: "Ligar verificação" }).click();
  await page.getByRole("dialog", { name: "Verificação ligada" }).getByRole("button", { name: "Já guardei" }).click();
  await expect(page.getByText("Ligada", { exact: true })).toBeVisible();

  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(SENHA);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByLabel(/Código/)).toBeVisible({ timeout: 10_000 });
  await expect(page).toHaveURL(/\/login/);

  // O código usado para ligar não vale de novo; o do intervalo seguinte sim.
  await page.getByLabel(/Código/).fill(totp(secret, 1));
  await expect(async () => {
    const entrar = page.getByRole("button", { name: /Entrar|Confirmar/ });
    if (await entrar.isVisible()) await entrar.click({ timeout: 1_000 }).catch(() => {});
    await expect(page).toHaveURL(/\/overview/, { timeout: 3_000 });
  }).toPass({ timeout: 15_000 });
});

test("apagar a conta pede a senha e encerra o acesso", async ({ page }) => {
  const { email } = await registerAndLogin(page);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Apagar conta" }).click();
  const dialog = page.getByRole("dialog", { name: "Apagar a conta" });

  await dialog.getByLabel("Sua senha").fill("senha errada");
  await dialog.getByRole("button", { name: "Apagar tudo" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();

  await dialog.getByLabel("Sua senha").fill(SENHA);
  await dialog.getByRole("button", { name: "Apagar tudo" }).click();
  await expect(page.getByRole("heading", { name: /Saiba quanto sobra/ })).toBeVisible({ timeout: 15_000 });

  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(SENHA);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "incorretos" })).toBeVisible({ timeout: 10_000 });
});
