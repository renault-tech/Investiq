import { Page, expect } from "@playwright/test";

export function uniqueEmail(prefix = "e2e"): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}@example.com`;
}

/** Registers a fresh user through the real UI and waits for the post-login redirect. */
export async function registerAndLogin(
  page: Page,
  opts?: { fullName?: string; skipTourDismiss?: boolean }
): Promise<{ email: string }> {
  const email = uniqueEmail();
  const password = "SenhaSegura123!";

  await page.goto("/register");
  if (opts?.fullName) {
    await page.getByLabel("Como podemos chamar você").fill(opts.fullName);
  }
  await page.getByLabel("E-mail").fill(email);
  // exact: true — sem isso, o botão "Mostrar senha" do PasswordInput (que
  // contém "senha" como substring do próprio aria-label) também casa e
  // vira strict-mode violation.
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Criar conta" }).click();

  await expect(page).toHaveURL(/\/overview/, { timeout: 15_000 });
  // Um usuário recém-criado ainda não viu nenhum tour — o balão abre
  // sozinho na primeira tela e seu backdrop (fixed inset-0) cobre a
  // página inteira, bloqueando cliques em qualquer outro elemento até
  // ser fechado. "Não mostrar mais" desativa o tour pro resto da sessão
  // (persistido em localStorage), então os testes não precisam lidar com
  // ele de novo a cada navegação.
  //
  // skipTourDismiss existe só para o cenário oposto: testar a interação
  // COM o balão aberto (ex.: um atalho de teclado que não deve funcionar
  // por baixo dele).
  if (!opts?.skipTourDismiss) {
    await dismissTourIfPresent(page);
  }
  return { email };
}

/** Fecha o balão de tour guiado se ele estiver aberto na tela atual,
 * desativando-o pro resto da sessão. Sem alvo pra clicar nesse cenário —
 * um balão que nunca abriu não é erro, só não há nada a fazer. */
export async function dismissTourIfPresent(page: Page): Promise<void> {
  const dismissAllBtn = page.getByRole("button", { name: "Não mostrar mais" });
  if (await dismissAllBtn.isVisible({ timeout: 2_000 }).catch(() => false)) {
    await dismissAllBtn.click();
  }
}

/** Cria a carteira pelo diálogo. Sem nenhuma ainda, o botão está no estado
 * vazio da tela com o mesmo texto do botão do diálogo ("Criar carteira"), por
 * isso cada passo é buscado dentro do seu lugar. */
export async function createPortfolio(page: Page, name: string): Promise<void> {
  if (!page.url().includes("/investments")) {
    await page.goto("/investments");
  }
  await page.getByRole("button", { name: /^(Criar|Nova) carteira$/ }).first().click();
  const dialog = page.getByRole("dialog", { name: "Nova carteira" });
  await dialog.getByLabel("Nome").fill(name);
  await dialog.getByRole("button", { name: "Criar carteira" }).click();
  await expect(dialog).not.toBeVisible({ timeout: 10_000 });
}

export async function addPosition(
  page: Page,
  opts: { ticker: string; quantity?: string; price?: string }
): Promise<void> {
  await page.getByRole("button", { name: "Adicionar ativo" }).click();
  const dialog = page.getByRole("dialog", { name: "Adicionar ativo" });
  await dialog.getByLabel("Código").fill(opts.ticker);
  if (opts.quantity) await dialog.getByLabel("Quantidade").fill(opts.quantity);
  if (opts.price) await dialog.getByLabel("Preço de compra (R$)").fill(opts.price);
  await dialog.getByRole("button", { name: "Adicionar", exact: true }).click();
  await expect(dialog).not.toBeVisible({ timeout: 10_000 });
}

/** Lança uma despesa pelo formulário do app. O campo de valor aceita o que a
 * pessoa digitaria ("123,45"). */
export async function addExpense(
  page: Page,
  amount: string,
  description: string,
  opts: { installments?: number } = {}
): Promise<void> {
  await page.getByRole("button", { name: "Nova transação" }).click();
  const dialog = page.getByRole("dialog", { name: "Nova transação" });
  await dialog.getByLabel("Valor (R$)").fill(amount);
  await dialog.getByLabel("Descrição").fill(description);
  if (opts.installments) {
    await dialog.getByRole("button", { name: "Parcelado" }).click();
    await dialog.getByLabel("Parcelas").fill(String(opts.installments));
  }
  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(dialog).not.toBeVisible({ timeout: 10_000 });
}

/** Contraste WCAG do texto contra o fundo que de fato aparece atrás dele,
 * somando as camadas translúcidas até a primeira opaca. */
export async function textContrast(locator: import("@playwright/test").Locator): Promise<number> {
  return locator.evaluate((el) => {
    const ctx = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true })!;
    const rgba = (color: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const over = (top: number[], base: number[]) => [0, 1, 2].map((i) => top[i] * top[3] + base[i] * (1 - top[3])).concat(1);
    const layers: number[][] = [];
    for (let n: Element | null = el; n; n = n.parentElement) {
      const c = rgba(getComputedStyle(n).backgroundColor);
      if (c[3] > 0) layers.push(c);
      if (c[3] >= 1) break;
    }
    const page = rgba(getComputedStyle(document.body).backgroundColor);
    const background = layers.reverse().reduce((base, layer) => over(layer, base), page[3] ? page : [255, 255, 255, 1]);
    const luminance = (c: number[]) => {
      const [r, g, b] = c.slice(0, 3).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [hi, lo] = [luminance(over(rgba(getComputedStyle(el).color), background)), luminance(background)].sort((a, b) => b - a);
    return (hi + 0.05) / (lo + 0.05);
  });
}
