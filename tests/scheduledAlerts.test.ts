import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import test from "node:test";
import type { Account, Budget, Category, RecurringSchedule, Transaction } from "../src/domain.ts";
import type { RateLookupFn } from "../src/multiCurrency.ts";
import {
  alertChannels,
  alertRateNeeds,
  alertsFromDate,
  isoWeekKey,
  isQuietHour,
  localClock,
  planAlerts,
  type AlertPrefs,
  type AlertsSnapshot,
} from "../src/scheduledAlerts.ts";

const ME = "00000000-0000-4000-8000-00000000000a";
const HOME = "10000000-0000-4000-8000-000000000001";
const TODAY = "2026-03-15"; // a Sunday

const account = (id: string, extra: Partial<Account> = {}): Account => ({
  id, user_id: ME, name: id, type: "current", currency: "AED", opening_balance: 0,
  opening_date: "2026-01-01", color: "", off_budget: false, household_id: null, household_owned: false, ...extra,
});
const tx = (id: string, date: string, amount: number, extra: Record<string, unknown> = {}) => ({
  id, date, amount, type: "expense", account_id: "bank", to_account_id: null, to_amount: null, category_id: null,
  payee: "", notes: "", tags: [], splits: [], fx_status: "exact", share_household_id: null, share_amount: null, ...extra,
}) as unknown as Transaction;
const category = (id: string, name: string, extra: Partial<Category> = {}): Category =>
  ({ id, user_id: ME, name, description: "", color: "", household_id: null, household_owned: false, ...extra });
const budget = (id: string, category_id: string, amount: number, extra: Partial<Budget> = {}): Budget =>
  ({ id, category_id, amount, start_month: "2026-01", end_month: null, household_id: null, rollover: false, ...extra });
const schedule = (id: string, name: string, start_date: string, extra: Partial<RecurringSchedule> = {}): RecurringSchedule => ({
  id, name, type: "expense", amount: 50000, amount_type: "fixed", account_id: "bank", to_account_id: null,
  category_id: null, frequency: "monthly", start_date, end_date: null, status: "active", notes: "", ...extra,
});

const snapshot = (extra: Partial<AlertsSnapshot> = {}): AlertsSnapshot => ({
  currency: "AED",
  accounts: [account("bank"), account("usd", { currency: "USD" })],
  categories: [category("food", "Food"), category("fun", "Fun"), category("home", "Home food", { household_id: HOME, household_owned: true })],
  budgets: [budget("b-food", "food", 100000), budget("b-fun", "fun", 50000)],
  recurring: [schedule("rent", "Rent", "2026-03-17"), schedule("gym", "Gym", "2026-01-10")],
  recurring_occurrences: [],
  transactions: [],
  ...extra,
});

const allOn: AlertPrefs = {
  email_enabled: true, upcoming_bill_enabled: true, upcoming_bill_days: 3, overdue_enabled: true,
  budget_80_enabled: true, budget_100_enabled: true, weekly_digest_enabled: true, digest_day: "sun",
  timezone: "Asia/Dubai", channels: { email: true, push: true },
};
const sameRate: RateLookupFn = (from, to) => ({ rate: from === to ? 1 : from === "USD" ? 3.6725 : null, estimated: from !== to });

test("channels follow the email and push switches", () => {
  assert.deepEqual(alertChannels(allOn), ["email", "push"]);
  assert.deepEqual(alertChannels({ ...allOn, email_enabled: false }), ["push"]);
  assert.deepEqual(alertChannels({ ...allOn, channels: { email: false, push: false } }), []);
  assert.deepEqual(planAlerts(snapshot(), { ...allOn, email_enabled: false, channels: {} }, ME, TODAY, sameRate), []);
});

test("local time and quiet hours", () => {
  const now = new Date("2026-03-15T03:30:00Z");
  assert.deepEqual(localClock("Asia/Dubai", now), { date: "2026-03-15", hour: 7 });
  assert.deepEqual(localClock("Europe/London", now), { date: "2026-03-15", hour: 3 });
  assert.deepEqual(localClock("Not/AZone", now), { date: "2026-03-15", hour: 7 });
  assert.equal(isQuietHour(7), true);
  assert.equal(isQuietHour(8), false);
  assert.equal(isQuietHour(22), true);
  assert.equal(isoWeekKey("2026-03-15"), "2026-W11");
  assert.equal(isoWeekKey("2027-01-01"), "2026-W53");
  assert.equal(alertsFromDate("2026-01-09"), "2025-12-01");
});

test("upcoming and overdue bills, one each per schedule", () => {
  const alerts = planAlerts(snapshot(), { ...allOn, weekly_digest_enabled: false }, ME, TODAY, sameRate);
  const upcoming = alerts.filter((a) => a.kind === "upcoming_bill");
  assert.deepEqual(upcoming.map((a) => a.key), ["upcoming_bill:rent:2026-03-17"]);
  assert.match(upcoming[0].body, /^Rent: AED\s500\.00, due in 2 days \(17 Mar\)$/);
  // Gym was due on the 10th of Jan, Feb and Mar: only the latest is sent.
  const overdue = alerts.filter((a) => a.kind === "overdue_bill");
  assert.deepEqual(overdue.map((a) => a.key), ["overdue_bill:gym:2026-03-10"]);
});

test("a recorded occurrence stops its alert", () => {
  const alerts = planAlerts(
    snapshot({
      transactions: [tx("t1", "2026-03-10", 50000)],
      recurring_occurrences: [{ id: "o1", recurring_id: "gym", occurrence_date: "2026-03-10", transaction_id: "t1" }],
    }),
    allOn, ME, TODAY, sameRate,
  );
  // February's is older than 30 days, so nothing is left to send.
  assert.deepEqual(alerts.filter((a) => a.kind === "overdue_bill"), []);
});

test("upcoming days come from Settings", () => {
  const alerts = planAlerts(snapshot(), { ...allOn, upcoming_bill_days: 1, overdue_enabled: false }, ME, TODAY, sameRate);
  assert.equal(alerts.filter((a) => a.kind === "upcoming_bill").length, 0);
});

test("budgets at 80% and over 100%, in the reporting currency", () => {
  const data = snapshot({
    transactions: [
      tx("t1", "2026-03-02", 85000, { category_id: "food" }),
      tx("t2", "2026-03-03", 10000, { category_id: "fun", account_id: "usd" }), // USD 100 ≈ AED 367.25
      tx("t3", "2026-03-04", 20000, { category_id: "fun" }),
      tx("t4", "2026-02-20", 99999, { category_id: "fun" }), // last month doesn't count
    ],
    recurring: [],
  });
  const alerts = planAlerts(data, { ...allOn, weekly_digest_enabled: false }, ME, TODAY, sameRate);
  assert.deepEqual(alerts.map((a) => a.key).sort(), ["budget_100:fun:2026-03", "budget_80:food:2026-03"]);
  const fun = alerts.find((a) => a.kind === "budget_100")!;
  assert.match(fun.body, /^Fun is over budget: AED\s567\.25 of AED\s500\.00$/);
  assert.deepEqual(alertRateNeeds(data, ME), [{ from: "USD", to: "AED", date: "2026-03-03" }]);

  // With only the 80% switch on, an overspent budget still gets the 80% alert.
  const only80 = planAlerts(data, { ...allOn, budget_100_enabled: false, weekly_digest_enabled: false }, ME, TODAY, sameRate);
  assert.deepEqual(only80.map((a) => a.key).sort(), ["budget_80:food:2026-03", "budget_80:fun:2026-03"]);
});

test("budgets count your own share and skip off-budget accounts and household budgets", () => {
  const data = snapshot({
    accounts: [account("bank"), account("savings", { off_budget: true })],
    budgets: [budget("b-food", "food", 100000), budget("b-home", "home", 1000, { household_id: HOME })],
    transactions: [
      // Half shared with the household: only AED 500 is yours.
      tx("t1", "2026-03-02", 100000, { category_id: "food", share_household_id: HOME, share_amount: 50000 }),
      tx("t2", "2026-03-02", 900000, { category_id: "food", account_id: "savings" }),
      tx("t3", "2026-03-02", 50000, { category_id: "home" }),
    ],
    recurring: [],
  });
  const alerts = planAlerts(data, { ...allOn, weekly_digest_enabled: false }, ME, TODAY, sameRate);
  assert.deepEqual(alerts, []);
});

test("the weekly summary only on the chosen day", () => {
  const data = snapshot({
    transactions: [
      tx("t1", "2026-03-10", 12000, { category_id: "food" }),
      tx("t2", "2026-03-12", 500000, { type: "income" }),
      tx("t3", "2026-03-01", 7000, { category_id: "food" }), // before the week
    ],
  });
  const sunday = planAlerts(data, allOn, ME, TODAY, sameRate).filter((a) => a.kind === "weekly_digest");
  assert.equal(sunday.length, 1);
  assert.equal(sunday[0].key, "weekly_digest:2026-W11");
  assert.match(sunday[0].body, /^Spent AED\s120\.00, earned AED\s5,000\.00\. 1 due this week\.$/);
  assert.ok(sunday[0].details.includes("Transactions recorded: 2"));
  assert.equal(planAlerts(data, { ...allOn, digest_day: "mon" }, ME, TODAY, sameRate).some((a) => a.kind === "weekly_digest"), false);
});

test("the scheduled-alerts function only needs files it can be deployed with", () => {
  const root = resolve(import.meta.dirname, "..");
  const seen = new Set<string>();
  const problems: string[] = [];
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const code = readFileSync(file, "utf8");
    for (const [, type, from] of code.matchAll(/^(?:import|export)\s+(type\s)?(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']/gm)) {
      if (type || from.startsWith("https://") || from.startsWith("npm:")) continue;
      const target = resolve(dirname(file), from);
      if (!from.startsWith(".") || !/\.ts$/.test(from) || !existsSync(target)) problems.push(`${relative(root, file)} imports ${from}`);
      else visit(target);
    }
  };
  visit(resolve(root, "supabase/functions/scheduled-alerts/index.ts"));
  assert.deepEqual(problems, []);
  assert.ok(seen.has(resolve(root, "src/scheduledAlerts.ts")));
  assert.ok(!seen.has(resolve(root, "src/i18n.ts")), "translations and React stay out of it");
});
