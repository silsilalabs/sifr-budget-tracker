import { expect, test, type Page } from "@playwright/test";

async function enterDemo(page: Page) {
  await page.goto("/");
  await expect(async () => {
    const banner = page.getByText(/exploring a sample workspace/i);
    if (!(await banner.isVisible())) {
      await page.getByRole("button", { name: /explore the demo/i }).click();
    }
    await expect(banner).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
}

const navTo = (page: Page, name: string) =>
  page.locator("aside nav").getByRole("button", { name, exact: true }).click();

test("matching a balance to the bank adds one adjustment, then matches", async ({ page }) => {
  await enterDemo(page);
  await navTo(page, "Accounts");
  const open = () =>
    page.getByRole("button", { name: /^Match balance to bank · / }).first().click();
  await open();
  let dialog = page.getByRole("dialog", { name: /Match balance/ });
  const shown = await dialog.getByRole("textbox", { name: /Balance your bank shows/ }).getAttribute("placeholder");
  const bank = (Number((shown ?? "0").replace(/,/g, "")) - 12.5).toFixed(2);
  await dialog.getByRole("textbox", { name: /Balance your bank shows/ }).fill(bank);
  await expect(dialog.getByRole("alert")).toContainText("Off by -AED 12.50");
  await dialog.getByRole("button", { name: /Add adjustment of -AED 12\.50/ }).click();
  await expect(dialog).toBeHidden();

  await open();
  dialog = page.getByRole("dialog", { name: /Match balance/ });
  await dialog.getByRole("textbox", { name: /Balance your bank shows/ }).fill(bank);
  await expect(dialog.getByRole("status")).toContainText("Balances match");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toBeHidden();
});

test("a CSV with a balance column is checked against the account", async ({ page }) => {
  await enterDemo(page);
  await navTo(page, "Activity");
  await page.getByRole("button", { name: /^Import transactions/ }).click();
  await page.getByRole("menuitem", { name: "CSV file" }).click();
  const dialog = page.getByRole("dialog");
  const csv = ["Date,Description,Amount,Balance", "28/12/2026,Corner Bakery,-18.50,1.00"].join("\n");
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "statement.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv, "utf-8"),
  });
  const check = dialog.locator(".statement-check");
  await expect(check.getByRole("textbox", { name: /Statement closing balance/ })).toHaveValue("1.00");
  await expect(check.getByRole("alert")).toContainText("Off by");
  const add = check.getByRole("checkbox", { name: /Also add a balance adjustment of/ });
  await add.check({ force: true });
  await expect(add).toBeChecked();
  await dialog.getByRole("button", { name: "Import 1 transactions" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Corner Bakery").first()).toBeVisible();
  await expect(page.getByText("Balance adjustment").first()).toBeVisible();
});
