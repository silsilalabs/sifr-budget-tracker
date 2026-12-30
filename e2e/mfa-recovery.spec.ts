import { expect, test, type Page } from "@playwright/test";

// A fake signed-in backend with two-factor sign-in, so the recovery screens run in the real app.
// Everything here is made up. `fake-mfa` in localStorage holds the fake account's state.
const FAKE_BACKEND = `
  import { MfaRequiredError } from "/src/backendTypes.ts";
  import { demoLedger as __demo } from "/src/demo.ts";
  const st = () => JSON.parse(localStorage.getItem("fake-mfa") || "{}");
  const put = (s) => localStorage.setItem("fake-mfa", JSON.stringify(s));
  const ledger = __demo();
  const listeners = new Set();
  const sessionOf = () => ({ token: "fake", user: { id: "fixture-owner", email: "owner@example.test", verified: true,
    mfaEnabled: st().factors.length > 0 } });
  const publish = () => { const s = sessionOf(); listeners.forEach((l) => l(s)); return s; };
  window.fakeCalls = [];
  export const backend = {
    kind: "supabase", url: "https://synthetic.invalid", mfaMethod: "totp",
    subscribe: (l) => { listeners.add(l); return () => listeners.delete(l); },
    signOut: () => listeners.forEach((l) => l(null)),
    async getSession() {
      if (st().pending) throw new MfaRequiredError("ch1", "Multi-factor authentication required.",
        { method: "totp", factorId: "f1", challengeId: "ch1", email: "owner@example.test" });
      return publish();
    },
    googleEnabled: async () => false,
    probeCollection: async () => true,
    list: async () => [],
    listCsvPresets: async () => [],
    loadCapturedAlerts: async () => ({ alerts: [], supported: true }),
    async load() { return ledger; },
    loadNotificationPrefs: async () => ({ prefs: {}, supported: false }),
    loadPushSubscriptions: async () => [],
    listApiKeys: async () => [],
    async verifyMfaTotp() { throw new Error("Invalid or expired verification code."); },
    async redeemMfaRecoveryCode(code) {
      window.fakeCalls.push("redeem:" + code);
      if (code !== "ABCDE-23456") throw new Error("That recovery code didn't work.");
      put({ ...st(), pending: false, factors: [], recovery: { total: 0, remaining: 0, created_at: null } });
      return publish();
    },
    async listTotpFactors() { return st().factors; },
    async loadMfaRecoveryStatus() { const r = st().recovery; return { total: r.total, remaining: r.remaining, createdAt: r.created_at }; },
    async createMfaRecoveryCodes() {
      const codes = Array.from({ length: 10 }, (_, i) => "K" + String(i).padStart(4, "2").replace(/[01]/g, "3") + "-PQRS" + "23456789AB"[i]);
      put({ ...st(), recovery: { total: 10, remaining: 10, created_at: new Date().toISOString() } });
      return codes;
    },
    async enrollTotpMfa(name) {
      window.fakeCalls.push("enroll:" + (name || ""));
      return { factorId: "f-new", qrCode: "", secret: "JBSWY3DPEHPK3PXP", uri: "otpauth://totp/x" };
    },
    async verifyTotpEnrollment(id, code) {
      const s = st();
      s.factors.push({ id, name: s.addName || "Authenticator", createdAt: "2026-12-30T10:00:00Z" });
      put(s);
      return publish();
    },
    async removeTotpFactor(id) { const s = st(); s.factors = s.factors.filter((f) => f.id !== id); put(s); return publish(); },
    async disableTotpMfa() { put({ ...st(), factors: [] }); return publish(); },
  };
`;

async function open(page: Page, state: unknown) {
  await page.route("**/src/client.ts*", async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    const body = source.replace(/export const backend = [\s\S]*?;\n/, FAKE_BACKEND);
    await route.fulfill({ response, body });
  });
  await page.addInitScript((value) => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("fake-mfa", value);
      sessionStorage.setItem("seeded", "1");
    }
  }, JSON.stringify(state));
  await page.goto("http://127.0.0.1:4184/?login=1");
}

const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/mfa-${name}.png`, fullPage: true });

test("a recovery code signs in after losing the phone and opens Security to set 2FA up again", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await open(page, {
    pending: true,
    factors: [{ id: "f1", name: "Authenticator", createdAt: "2026-11-01T10:00:00Z" }],
    recovery: { total: 10, remaining: 10, created_at: "2026-11-01T10:00:00Z" },
  });
  await page.getByRole("button", { name: "Lost your phone? Use a recovery code" }).click();
  const field = page.getByLabel("Recovery code");
  await field.fill("abcde 2345");
  await expect(field).toHaveValue("ABCDE-2345");
  await page.getByRole("button", { name: "Verify and sign in" }).click();
  await expect(page.getByText("That recovery code didn't work.")).toBeVisible();
  await field.fill("abcde23456");
  await shot(page, "sign-in");
  await page.getByRole("button", { name: "Verify and sign in" }).click();
  await expect(page.getByText("You signed in with a recovery code, so two-factor sign-in is off.")).toBeVisible();
  await page.locator("fieldset.security-field").screenshot({ path: "test-results/mfa-after-recovery-panel.png" });
  expect(await page.evaluate(() => (window as unknown as { fakeCalls: string[] }).fakeCalls)).toEqual([
    "redeem:ABCDE-2345",
    "redeem:ABCDE-23456",
  ]);
});

test("Security lists phones, adds a second one and makes recovery codes", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await open(page, {
    factors: [{ id: "f1", name: "Authenticator", createdAt: "2026-11-01T10:00:00Z" }],
    recovery: { total: 10, remaining: 7, created_at: "2026-11-01T10:00:00Z" },
  });
  await page.getByRole("complementary").getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByText("7 of 10 codes left.", { exact: false })).toBeVisible();
  await expect(page.getByText("Authenticator", { exact: true })).toBeVisible();
  await page.locator("fieldset.security-field").screenshot({ path: "test-results/mfa-security-panel.png" });

  await page.getByPlaceholder("Name, like Work phone").fill("Tablet");
  await page.getByRole("button", { name: "Add another phone" }).click();
  await expect(page.getByRole("button", { name: "Verify & add phone" })).toBeVisible();
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("fake-mfa")!);
    localStorage.setItem("fake-mfa", JSON.stringify({ ...s, addName: "Tablet" }));
  });
  await page.getByLabel("6-digit verification code").fill("123456");
  await page.getByRole("button", { name: "Verify & add phone" }).click();
  await expect(page.getByText("Second phone added.", { exact: false })).toBeVisible();
  await expect(page.getByText("Tablet", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Make new codes" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Make new codes" }).click();
  const list = page.getByRole("list", { name: "Recovery codes" });
  await expect(list.getByRole("listitem")).toHaveCount(10);
  await expect(page.getByText("10 of 10 codes left.", { exact: false })).toBeVisible();
  await page.locator("fieldset.security-field").screenshot({ path: "test-results/mfa-codes-panel.png" });
  await page.getByRole("button", { name: "I've saved them" }).click();
  await expect(list).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { fakeCalls: string[] }).fakeCalls)).toContain("enroll:Tablet");
});
