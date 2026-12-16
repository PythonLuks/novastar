import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

test("corporate access, recognition, file privacy and employee portal", async ({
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

  const email = "portal" + id + "@example.test";
  const secret = crypto.randomUUID();
  await button("Acessos").click();
  await page.locator("[name=email]").fill(email);
  await page.locator("[name=password]").fill(secret);
  await page.locator("form [name=role]").first().selectOption("portal");
  await button("Criar acesso").click();
  await expect(
    page.locator("article").filter({ hasText: email }),
  ).toBeVisible();
  await button("Pessoas").click();
  await page.locator("summary").click();
  for (const [name, value] of Object.entries({
    name: id,
    department: "Test",
    position: "Designer",
    email,
    salary: "5400",
    benefits: "600",
  })) {
    await page.locator("[name=" + name + "]").fill(value);
  }
  await button("Salvar cadastro").click();
  await expect(
    page.locator("article").filter({ hasText: email }),
  ).toBeVisible();
  await button("DRE").click();
  await page.locator("[name=description]").fill(id);
  await page.locator("[name=amount]").fill("189,20");
  await button("Reconhecer valor").click();
  await expect(page.locator(".line").filter({ hasText: id })).toBeVisible();
  await button("Documentos").click();
  const org = await page.locator(".company select").inputValue();
  for (const personal of [false, true]) {
    await page
      .locator("[name=title]")
      .fill((personal ? "Personal" : "Private") + id);
    await page.locator("[name=category]").fill("Test");
    await page
      .locator("[name=employee]")
      .selectOption(personal ? { label: id + " · " + email } : "");
    await page
      .locator("[name=file]")
      .setInputFiles({
        name: "test.png",
        mimeType: "image/png",
        buffer: Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
          "base64",
        ),
      });
    await button("Enviar documento").click();
    await expect(
      page
        .locator("article")
        .filter({ hasText: (personal ? "Personal" : "Private") + id }),
    ).toHaveCount(1);
  }
  const privateUrl = await page
    .locator("article")
    .filter({ hasText: "Private" + id })
    .locator("a")
    .getAttribute("href");
  await button("Sair").click();
  await expect(button("Entrar")).toBeVisible();
  await page.locator("[name=email]").fill(email);
  await page.locator("[name=password]").fill(secret);
  await button("Entrar").click();
  await expect(page.locator("article")).toHaveCount(1);
  await expect(page.locator("article")).toContainText(email);
  await button("Documentos").click();
  await expect(page.locator("article")).toHaveCount(1);
  const status = (url: string) =>
    page.evaluate(async (u) => (await fetch(u)).status, url);
  expect(await status(privateUrl!)).toBe(404);
  expect(await status("/api/ledger/" + org)).toBe(403);
  expect(await status("/api/ledger/" + org + "/income")).toBe(403);
  expect(
    await status((await page.locator("article a").getAttribute("href"))!),
  ).toBe(200);
});
