import { expect, test, type Page } from "@playwright/test";
import { enterDemo, navTo } from "./demoHelpers";

async function shot(page: Page, testInfo: import("@playwright/test").TestInfo, name: string) {
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path });
  await testInfo.attach(name, { path, contentType: "image/png" });
}

test("web: budgets show today's pace and a daily amount for the month under way", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  // Mid-month, so the pace marker sits halfway along each bar.
  await page.clock.setFixedTime(new Date("2026-12-15T10:00:00+04:00"));
  await enterDemo(page);
  await navTo(page, "Budgets");
  const rows = page.locator(".budget-row");
  await expect(rows.first()).toBeVisible();
  // Rows with money left get a pace line and a marker on the bar.
  const pacedCount = await page.locator(".budget-row .budget-pace").count();
  expect(pacedCount).toBeGreaterThan(0);
  await expect(page.locator(".budget-row .budget-pace-mark")).toHaveCount(pacedCount);
  // A used-up limit (the demo's rent is paid in full) shows no pace.
  await expect(page.locator(".budget-row", { has: page.locator("b", { hasText: /^Rent$/ }) }).locator(".budget-pace")).toHaveCount(0);
  await expect(page.locator(".budget-pace").first()).toHaveText(/(over pace|under pace|On pace)/);
  await expect(page.locator(".budget-row.over .budget-pace")).toHaveCount(0);
  await page.locator(".budget-grid").first().scrollIntoViewIfNeeded();
  await shot(page, testInfo, "budget-pace-web");

  // Last month is finished, so it has no pace.
  await page.getByRole("button", { name: /previous month/i }).first().click();
  await expect(page.locator(".budget-pace")).toHaveCount(0);
});

test("android: budget pace in Arabic, dark", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-12-15T10:00:00+04:00"));
  await page.addInitScript(() => {
    localStorage.setItem("qadr-theme", "dark");
    localStorage.setItem("qadr.locale", "ar");
  });
  await page.goto("http://127.0.0.1:4184/?apk=1");
  await page.getByRole("button", { name: /explore the demo|استكشف/i }).first().click();
  await page.locator(".m-bottom-nav, nav").getByRole("button", { name: "تحليلات", exact: true }).click();
  await page.getByRole("tab", { name: "الميزانيات" }).click();
  await expect(page.locator(".m-bar-pace").first()).toBeVisible();
  await expect(page.getByText(/الوتيرة المتوقعة/).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await shot(page, testInfo, "budget-pace-android-ar");
});
