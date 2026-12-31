import { test, expect } from "@playwright/test";
import { addExpense, registerAndLogin } from "./helpers";

test("register an expense and see it reflected in the monthly summary and table", async ({ page }) => {
  await registerAndLogin(page);
  await page.goto("/finances");

  await addExpense(page, "123,45", "Compra E2E");

  await expect(page.getByRole("table").getByText("Compra E2E")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("R$ 123,45").first()).toBeVisible({ timeout: 10_000 });
});

test("excluir tira da tabela e o aviso permite desfazer", async ({ page }) => {
  await registerAndLogin(page);
  await page.goto("/finances");
  await addExpense(page, "50", "Transação para excluir");

  const row = page.locator("tr", { hasText: "Transação para excluir" });
  await row.getByRole("button", { name: /^excluir/i }).click();
  await expect(row).not.toBeVisible({ timeout: 10_000 });

  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(row).toBeVisible({ timeout: 10_000 });
});

test("apagar a primeira parcela não oferece 'esta e as futuras' — seria idêntico a 'toda a série'", async ({ page }) => {
  await registerAndLogin(page);
  await page.goto("/finances");

  await addExpense(page, "300", "Compra parcelada E2E", { installments: 3 });

  // As parcelas 2 e 3 caem em meses futuros — só a primeira aparece na
  // tabela do mês corrente.
  const row = page.locator("tr", { hasText: "Compra parcelada E2E" });
  await expect(row).toBeVisible({ timeout: 10_000 });

  await row.getByRole("button", { name: /^excluir/i }).click();

  // O antigo fluxo encadeava dois window.confirm — "OK apaga tudo, Cancelar
  // deixa escolher". Agora cada desfecho é um botão nomeado, lado a lado.
  const dialog = page.getByRole("dialog", { name: "Excluir parcela" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Só esta parcela/ })).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Toda a série/ })).toBeVisible();
  // Na parcela 1/3 não há parcela anterior: "esta e as futuras" seria
  // idêntico a "toda a série", então não deve aparecer como opção à parte.
  await expect(dialog.getByRole("button", { name: /Esta e as futuras/ })).not.toBeVisible();

  await dialog.getByRole("button", { name: /Só esta parcela/ }).click();
  await expect(dialog).not.toBeVisible({ timeout: 10_000 });
  await expect(row).not.toBeVisible({ timeout: 10_000 });
});

test("apagar uma parcela do meio da série oferece os três desfechos", async ({ page }) => {
  await registerAndLogin(page);
  await page.goto("/finances");

  await addExpense(page, "400", "Parcela do meio E2E", { installments: 4 });

  // Avança para o mês seguinte, onde cai a parcela 2/4 — tem parcela
  // anterior (1) e parcelas futuras (3, 4), então as três opções fazem sentido.
  await page.getByRole("button", { name: "Próximo mês" }).click();
  const row = page.locator("tr", { hasText: "Parcela do meio E2E" });
  await expect(row).toBeVisible({ timeout: 10_000 });

  await row.getByRole("button", { name: /^excluir/i }).click();
  const dialog = page.getByRole("dialog", { name: "Excluir parcela" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Só esta parcela/ })).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Esta e as futuras \(3 parcelas\)/ })).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Toda a série \(4 parcelas\)/ })).toBeVisible();

  await dialog.getByRole("button", { name: /Esta e as futuras/ }).click();
  await expect(dialog).not.toBeVisible({ timeout: 10_000 });
  await expect(row).not.toBeVisible({ timeout: 10_000 });

  // A parcela 1, no mês anterior, não deve ter sido afetada por "esta e as futuras".
  await page.getByRole("button", { name: "Mês anterior" }).click();
  await expect(page.locator("tr", { hasText: "Parcela do meio E2E" })).toBeVisible({ timeout: 10_000 });
});

test("clicar no cabeçalho ordena a tabela e inverte a ordem", async ({ page }) => {
  await registerAndLogin(page);
  await page.goto("/finances");

  await addExpense(page, "900", "Média AAA");
  await addExpense(page, "1000", "Alta BBB");
  await addExpense(page, "50", "Baixa CCC");
  await expect(page.getByRole("table").getByText("Baixa CCC")).toBeVisible({ timeout: 10_000 });

  const descricoes = async () =>
    (await page.getByRole("table").locator("tbody tr").allInnerTexts())
      .map((t) => (t.match(/(Alta BBB|Média AAA|Baixa CCC)/) ?? [""])[0])
      .filter(Boolean);

  // Primeiro clique numa coluna ordena decrescente.
  await page.getByRole("button", { name: "Ordenar por Valor" }).click();
  await expect.poll(descricoes).toEqual(["Alta BBB", "Média AAA", "Baixa CCC"]);

  // Segundo clique na mesma coluna inverte.
  await page.getByRole("button", { name: "Ordenar por Valor" }).click();
  await expect.poll(descricoes).toEqual(["Baixa CCC", "Média AAA", "Alta BBB"]);

  // Texto começa de A a Z, que é como se procura um nome.
  await page.getByRole("button", { name: "Ordenar por Descrição" }).click();
  await expect.poll(descricoes).toEqual(["Alta BBB", "Baixa CCC", "Média AAA"]);
});
