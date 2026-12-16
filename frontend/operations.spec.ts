import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

test("statement replay, reconciliation, budget and access", async ({
  page,
}) => {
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

  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const id = String(Date.now());
  await button("Conciliação").click();
  const file = page.locator("input[type=file]");
  const csv = {
    name: "bank.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "id;data;descricao;valor\n" + id + ";2025-11-02;Teste " + id + ";-12,45",
    ),
  };
  for (let i = 0; i < 2; i++) {
    await file.setInputFiles(csv);
    await button("Confirmar importação").click();
    await expect(button("Confirmar importação")).toBeHidden();
  }
  const line = page.locator("article").filter({ hasText: "Teste " + id });
  await expect(line).toHaveCount(1);
  page.on("dialog", (d) => d.accept());
  await line.getByText("Criar lançamento e conciliar").click();
  await expect(line.getByText("Conciliado", { exact: false })).toBeVisible();
  await line.getByText("Desvincular").click();
  await line.locator("select").selectOption({ index: 1 });
  await line.getByText("Vincular", { exact: true }).click();
  await expect(line.getByText("Desvincular")).toBeVisible();
  await file.setInputFiles({
    name: "data.ofx",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "<OFX><CURDEF>BRL</CURDEF><BANKTRANLIST><STMTTRN><DTPOSTED>20251102<TRNAMT>19.90<FITID>" +
        id +
        "ofx<MEMO>OFX " +
        id +
        "</STMTTRN></BANKTRANLIST></OFX>",
    ),
  });
  await button("Confirmar importação").click();
  await expect(
    page.locator("article").filter({ hasText: "OFX " + id }),
  ).toHaveCount(1);
  await button("Relatórios").click();
  await page.locator("input[type=month]").fill("2025-11");
  await page.locator("[name=limit]").fill("500,00");
  await button("Salvar orçamento").click();
  await expect(page.getByText("R$ 500,00", { exact: true })).toBeVisible();
  await button("Acessos").click();
  const email = "reader" + id + "@example.test";
  const secret = crypto.randomUUID();
  await page.locator("[name=email]").fill(email);
  await page.locator("[name=password]").fill(secret);
  await button("Criar acesso").click();
  await expect(
    page.locator("article").filter({ hasText: email }),
  ).toBeVisible();
  await button("Sair").click();
  await expect(button("Entrar")).toBeVisible();
  await page.locator("[name=email]").fill(email);
  await page.locator("[name=password]").fill(secret);
  await button("Entrar").click();
  await expect(button("Movimentações")).toBeVisible();
  await expect(button("Novo lançamento")).toHaveCount(0);
  await expect(button("Acessos")).toHaveCount(0);
  await button("Relatórios").click();
  await expect(page.getByText("Fluxo de caixa realizado")).toBeVisible();
  await expect(button("Salvar orçamento")).toHaveCount(0);
});

