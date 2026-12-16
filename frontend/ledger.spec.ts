import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

test("record and reverse in isolated local database", async ({ page }) => {
  test.skip(
    process.env.LEDGER_TEST !== "1",
    "Requires isolated backend on 18080",
  );
  const password = readFileSync("../.env", "utf8")
    .match(/^LOCAL_PASSWORD=(.+)$/m)![1]
    .trim();
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const response = await route.fetch({
      url: "http://127.0.0.1:18080" + new URL(request.url()).pathname,
    });
    await route.fulfill({ response });
  });
  await page.goto("http://127.0.0.1:5173");
  await page.getByLabel("E-mail").fill("admin@local.test");
  await page.locator("[name=password]").fill(password);
  await page.locator("[name=password]").press("Enter");
  await page
    .getByRole("button", { name: "Movimentações", exact: true })
    .click();
  await page.getByText("Novo lançamento").click();
  const label = "Teste " + Date.now();
  await page.locator("[name=description]").fill(label);
  await page.locator("[name=amount]").fill("10,17");
  await page.getByText("Salvar lançamento").click();
  const search = page.getByRole("searchbox");
  await search.fill(label);
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText("Entrada");
  await expect(page.locator("tbody tr")).toContainText("R$ 10,17");
  await page.getByLabel("Filtrar por mês").fill("2001-01");
  await expect(page.getByText("Nenhum lançamento encontrado.")).toBeVisible();
  await page.getByText("Limpar filtros").click();
  await page.getByText(label, { exact: true }).click();
  await page.getByText("Estornar", { exact: true }).click();
  await page.getByText("Confirmar estorno").click();
  await expect(page.getByText("Estorno · " + label)).toBeVisible();

  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const modal = page.getByRole("dialog");
  await button("Excluir lançamento · " + label).click();
  await button("Cancelar").click();
  await expect(button(label)).toBeVisible();
  await button("Excluir lançamento · " + label).click();
  await button("Confirmar exclusão").click();
  await expect(modal).toBeHidden();
  await expect(button(label)).toHaveCount(0);
  await expect(button("Estorno · " + label)).toHaveCount(0);
  await button("Contas").click();
  if (await button("Definir saldo inicial").count()) {
    await button("Definir saldo inicial").click();
    await modal.locator("[name=amount]").fill("0");
    await button("Salvar saldo inicial").click();
    await expect(modal).toBeHidden();
  }
  await button("Nova conta").click();
  await modal.locator("[name=name]").fill(label);
  await modal.locator("[name=amount]").fill("100,00");
  await button("Salvar conta").click();
  const account = page.locator("article").filter({ hasText: label });
  await expect(account).toContainText("R$ 100,00");
  await button("Transferir").click();
  await modal.locator("[name=destination]").selectOption({ label });
  await modal.locator("[name=amount]").fill("12,50");
  await modal.getByRole("button", { name: "Transferir" }).click();
  await expect(account).toContainText("R$ 112,50");
  await button("Vencimentos").click();
  await button("Novo vencimento").click();
  await modal.locator("[name=account]").selectOption({ label });
  await modal.locator("[name=description]").fill("Boleto " + label);
  await modal.locator("[name=amount]").fill("22,25");
  await button("Salvar vencimento").click();
  const bill = page.locator("article").filter({ hasText: "Boleto " + label });
  await expect(bill).toBeVisible();
  const projected = page.locator(".projection strong").last();
  await expect(projected).toContainText("R$");
  const before = await projected.innerText();
  await bill.getByRole("button").click();
  await modal.getByRole("button", { name: "Registrar pagamento" }).click();
  await expect(bill).toContainText("Pago");
  await expect(projected).toHaveText(before);
  await button("Contas").click();
  await expect(account).toContainText("R$ 90,25");
  await button("Movimentações").click();
  await button("Boleto " + label).click();
  await button("Estornar").click();
  await button("Confirmar estorno").click();
  await expect(modal).toBeHidden();
  await button("Vencimentos").click();
  await expect(bill).toContainText("Em aberto");
  await button("Contas").click();
  await expect(account).toContainText("R$ 112,50");

  await button("Vencimentos").click();
  await button("Novo vencimento").click();
  await modal.locator("[name=description]").fill("Recorrente " + label);
  await modal.locator("[name=amount]").fill("15,25");
  await modal.getByLabel("Frequência").selectOption("monthly");
  await modal.locator("[name=occurrences]").fill("3");
  await button("Salvar vencimento").click();
  await expect(
    page
      .locator("article")
      .filter({ hasText: "Recorrente " + label })
      .filter({ hasText: "15,25" }),
  ).toHaveCount(3);
});
