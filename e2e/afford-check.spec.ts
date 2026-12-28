import { expect, test, type Page } from "@playwright/test";
import { enterDemo, topDialog } from "./demoHelpers";

async function shot(page: Page, testInfo: import("@playwright/test").TestInfo, name: string) {
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path });
  await testInfo.attach(name, { path, contentType: "image/png" });
}

test("web: until payday card, the afford check and its hand-off to Quick Add", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await enterDemo(page);
  const card = page.locator(".payday-card");
  await expect(card.getByRole("heading", { name: "Until payday" })).toBeVisible();
  await expect(card).toContainText("a day");
  await expect(card).toContainText(/days? to payday/);

  await card.getByRole("button", { name: "Can I afford this?" }).click();
  const dialog = topDialog(page);
  await expect(dialog.getByRole("heading", { name: "Can I afford this?" })).toBeVisible();
  await dialog.getByLabel(/^Price/).fill("450");
  await expect(dialog.locator(".afford-verdict")).toHaveText(/Yes|tighter|goals|Not before payday/);
  await expect(dialog.locator(".afford-compare")).toContainText("After this");
  await dialog.getByRole("button", { name: "Why?" }).click();
  await expect(dialog).toContainText("Free to spend until payday");
  await shot(page, testInfo, "afford-check-web");

  // A huge price can't be covered before payday.
  await dialog.getByLabel(/^Price/).fill("9999999");
  await expect(dialog.locator(".afford-verdict")).toHaveText("Not before payday");

  await dialog.getByLabel(/^Price/).fill("45");
  await dialog.getByLabel("What is it? (optional)").fill("Concert ticket");
  await dialog.getByRole("button", { name: "Add as expense" }).click();
  const quick = topDialog(page);
  await expect(quick.getByRole("heading", { name: "Add transaction" })).toBeVisible();
  await expect(quick.locator('input[name="amount"]')).toHaveValue("45");
  await expect(quick.locator(".payday-hint")).toContainText("After this:");
});

test("web: payday day setting is kept on the device", async ({ page }) => {
  await enterDemo(page);
  await page.locator(".payday-card").getByRole("button", { name: "Can I afford this?" }).click();
  const dialog = topDialog(page);
  await dialog.getByRole("button", { name: "Why?" }).click();
  await dialog.getByRole("switch", { name: "Count savings accounts as money to spend" }).click();
  const stored = await page.evaluate(() => localStorage.getItem("qadr.untilPayday"));
  expect(JSON.parse(stored ?? "{}")).toMatchObject({ includeSavings: false });
});

test("android: until payday card in Arabic, dark", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("qadr-theme", "dark");
    localStorage.setItem("qadr.locale", "ar");
  });
  await page.goto("http://127.0.0.1:4184/?apk=1");
  await page.getByRole("button", { name: /explore the demo|استكشف/i }).first().click();
  const card = page.locator(".payday-card");
  await expect(card.getByRole("heading", { name: "حتى الراتب" })).toBeVisible();
  await card.scrollIntoViewIfNeeded();
  await shot(page, testInfo, "until-payday-android-ar");
  await card.getByRole("button", { name: "هل أقدر على شرائه؟" }).click();
  const dialog = topDialog(page);
  await dialog.locator('input[name="price"]').fill("200");
  await expect(dialog.locator(".afford-verdict")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await shot(page, testInfo, "afford-check-android-ar");
});
