import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
const password = readFileSync("../.env", "utf8")
  .match(/^LOCAL_PASSWORD=(.+)$/m)![1]
  .trim();
test("local session and workspace", async ({ page }) => {
  await page.goto("http://127.0.0.1:5173");
  await page.getByLabel("E-mail").fill("admin@local.test");
  await page.locator("[name=password]").fill(password);
  await page.locator("[name=password]").press("Enter");
  await expect(page.getByText("Movimentações")).toBeVisible({ timeout: 12000 });
  await page
    .getByRole("button", { name: "Movimentações", exact: true })
    .click();
  await page.getByText("Novo lançamento").click();
  await expect(page.getByLabel("Descrição", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 375, height: 780 });
  await page.getByLabel("Alternar tema").click();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await page.getByText("Sair").click();
  await expect(page.getByText("Acessar conta")).toBeVisible();
});
