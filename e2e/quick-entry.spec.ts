import { expect, test, type Page } from "@playwright/test";
import { enterDemo, topDialog } from "./demoHelpers";

/* Typing "coffee 15" into Quick add's "Type it" line (src/quickEntry.ts). Demo mode only, made-up entries. */

async function shot(page: Page, testInfo: import("@playwright/test").TestInfo, name: string) {
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path });
  await testInfo.attach(name, { path, contentType: "image/png" });
}

/* The app's "today" is the UAE date (src/domain.ts uaeToday), so the test must use it too. CI runs in UTC,
   where between 20:00 and midnight the UTC date is a day behind Dubai's. */
function isoDaysAgo(n: number) {
  const todayUae = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date());
  const d = new Date(`${todayUae}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

async function openQuickAdd(page: Page) {
  await page.getByRole("heading", { level: 1 }).first().click();
  await page.keyboard.press("n");
  const quick = page.getByRole("dialog", { name: "Add transaction" });
  await expect(quick.locator('input[name="quick_entry"]')).toBeFocused();
  return quick;
}

test("web: one typed line fills Quick add and Enter saves it", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await enterDemo(page);

  const quick = await openQuickAdd(page);
  const line = quick.locator('input[name="quick_entry"]');
  // Spinneys has gone to Groceries before, so history picks the category.
  await line.fill("Spinneys 85.50 yesterday from cash wallet #weekly");
  await expect(quick.locator('input[name="amount"]')).toHaveValue("85.50");
  await expect(quick.locator('input[name="payee"]')).toHaveValue("Spinneys");
  await expect(quick.locator('select[name="category_id"] option:checked')).toHaveText(/Groceries/);
  await expect(quick.locator('select[name="account_id"] option:checked')).toHaveText(/Cash wallet/);
  await expect(quick.locator('input[type="date"]')).toHaveValue(isoDaysAgo(1));
  await expect(quick).toContainText("Picked from your past expenses with this payee");
  await shot(page, testInfo, "quick-entry-web");

  // Taking the date and account back out puts those fields back.
  await line.fill("Spinneys 85.50");
  await expect(quick.locator('input[type="date"]')).toHaveValue(isoDaysAgo(0));
  await expect(quick.locator('select[name="account_id"] option:checked')).not.toHaveText(/Cash wallet/);

  await line.fill("Test quick line cafe 15");
  await expect(quick.locator('input[name="amount"]')).toHaveValue("15");
  await line.press("Enter");
  await expect(quick).toHaveCount(0);

  await page.locator("aside nav").getByRole("button", { name: "Activity", exact: true }).click();
  await expect(page.getByText("Test quick line cafe").first()).toBeVisible();
});

test("web: a plus sign or income word makes it income, and a named category is picked", async ({ page }) => {
  await enterDemo(page);
  const quick = await openQuickAdd(page);
  await quick.locator('input[name="quick_entry"]').fill("+500 salary");
  await expect(quick.locator(".quick-add-kinds .active")).toContainText("Income");
  await expect(quick.locator('select[name="category_id"] option:checked')).toHaveText(/Salary/);
  await expect(quick).toContainText("Picked from the category name you typed");
  await quick.locator('input[name="quick_entry"]').fill("taxi 30 usd");
  await expect(quick.locator(".quick-add-kinds .active")).toContainText("Expense");
  await expect(quick.locator('input[name="amount"]')).toHaveValue("30");
  await expect(quick.getByText("Charged to account", { exact: false })).toBeVisible();
});

test("web: Arabic words and digits", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => localStorage.setItem("qadr.locale", "ar"));
  await page.goto("/");
  await page.getByRole("button", { name: /explore the demo|استكشف/i }).first().click();
  await page.getByRole("heading", { level: 1 }).first().click();
  await page.keyboard.press("n");
  const quick = topDialog(page);
  const line = quick.locator('input[name="quick_entry"]');
  await expect(line).toBeFocused();
  await line.fill("قهوة ١٥ أمس");
  await expect(quick.locator('input[name="amount"]')).toHaveValue("15");
  await expect(quick.locator('input[name="payee"]')).toHaveValue("قهوة");
  await expect(quick.locator('input[type="date"]')).toHaveValue(isoDaysAgo(1));
  await shot(page, testInfo, "quick-entry-web-ar");
});

test("android: the Type it line fills the sheet, in Arabic and dark", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("qadr-theme", "dark");
    localStorage.setItem("qadr.locale", "ar");
  });
  await page.goto("http://127.0.0.1:4184/?apk=1");
  await page.getByRole("button", { name: /explore the demo|استكشف/i }).first().click();
  await page.getByRole("button", { name: "إضافة معاملة" }).first().click();
  const sheet = page.locator(".m-qa-sheet");
  await expect(sheet).toBeVisible();
  await sheet.getByLabel("اكتبها").fill("Spinneys ٨٥ أمس");
  await expect(sheet.locator(".m-qa-amount-num")).toHaveText("85");
  await expect(sheet.getByLabel("المستفيد")).toHaveValue("Spinneys");
  await expect(sheet).toContainText("Groceries");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await shot(page, testInfo, "quick-entry-android-ar");

  await sheet.getByLabel("اكتبها").fill("Test sheet line ٢٢");
  await sheet.getByLabel("اكتبها").press("Enter");
  await expect(sheet).toHaveCount(0);
});

test("android: English, light", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:4184/?apk=1");
  await page.getByRole("button", { name: /explore the demo/i }).first().click();
  await page.getByRole("button", { name: "Add transaction" }).first().click();
  const sheet = page.locator(".m-qa-sheet");
  await sheet.getByLabel("Type it").fill("coffee 15");
  await expect(sheet.locator(".m-qa-amount-num")).toHaveText("15");
  await expect(sheet.getByLabel("Payee")).toHaveValue("coffee");
  await shot(page, testInfo, "quick-entry-android");
});
