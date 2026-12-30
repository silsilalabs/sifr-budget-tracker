// Bill and budget alerts that arrive while the app is closed: upcoming and overdue
// recurring items, budgets at 80% and over 100%, and a weekly summary. The
// scheduled-alerts Edge Function loads one person's data and their choices from
// Settings > Notifications, and this file decides what to send and what it says. The
// numbers come from the same functions the Budgets and Recurring pages use.
//
// Alerts look at your own money (the "me" workspace): your own accounts, without the
// part of an expense you shared into a household, and budgets that aren't a household's.
//
// The server answers for several people at once, so nothing here may set the shared
// main currency: the currency is always passed along.

import { budgetReport, NEAR_LIMIT_RATIO } from "./budgets.ts";
import { formatCurrency, normalizeCurrencyCode } from "./currency.ts";
import {
  addDaysIso,
  defaultUserSettings,
  type Account,
  type Budget,
  type Category,
  type Ledger,
  type RecurringOccurrenceRecord,
  type RecurringSchedule,
  type Transaction,
} from "./domain.ts";
import { applyPersonalSpendingExclusion } from "./householdWorkspaces.ts";
import {
  accountCurrencyMap,
  convertTransactionToReporting,
  type RateLookupFn,
} from "./multiCurrency.ts";
import { budgetLedger } from "./offBudget.ts";
import type { RateNeed } from "./publicApi.ts";
import { buildIntelligentForecast } from "./recurringForecast.ts";
import { scopeLedger } from "./scope.ts";

export const ALERT_KINDS = [
  "upcoming_bill",
  "overdue_bill",
  "budget_80",
  "budget_100",
  "weekly_digest",
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];
export type AlertChannel = "email" | "push";

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

/** Alerts wait for the morning rather than arrive in the night (local time). */
export const SEND_FROM_HOUR = 8;
export const SEND_UNTIL_HOUR = 22;
/** Unconfirmed items older than this are left to the Recurring page. */
export const OVERDUE_LOOKBACK_DAYS = 30;

/** One row of qadr_notification_prefs. */
export interface AlertPrefs {
  email_enabled: boolean;
  upcoming_bill_enabled: boolean;
  upcoming_bill_days: number;
  overdue_enabled: boolean;
  budget_80_enabled: boolean;
  budget_100_enabled: boolean;
  weekly_digest_enabled: boolean;
  digest_day: string;
  timezone: string;
  channels: Record<string, unknown> | null;
}

/** What qadr_alerts_snapshot() returns for one person. */
export interface AlertsSnapshot {
  currency: string;
  accounts: Account[];
  categories: Category[];
  budgets: Budget[];
  recurring: RecurringSchedule[];
  recurring_occurrences: RecurringOccurrenceRecord[];
  transactions: Transaction[];
}

export interface PlannedAlert {
  kind: AlertKind;
  /** Same thing, same period: sent once. The channel is added in front of it. */
  key: string;
  /** Period the alert is about: a date, a month or an ISO week. */
  period: string;
  title: string;
  body: string;
  /** Longer lines for the email. */
  details: string[];
}

/** Which channels a person has switched on. */
export function alertChannels(prefs: AlertPrefs): AlertChannel[] {
  const c = prefs.channels ?? {};
  const out: AlertChannel[] = [];
  if (prefs.email_enabled && c.email !== false) out.push("email");
  if (c.push === true) out.push("push");
  return out;
}

export function wantsAnyAlert(prefs: AlertPrefs): boolean {
  return (
    alertChannels(prefs).length > 0 &&
    (prefs.upcoming_bill_enabled ||
      prefs.overdue_enabled ||
      prefs.budget_80_enabled ||
      prefs.budget_100_enabled ||
      prefs.weekly_digest_enabled)
  );
}

/** The local date and hour in a time zone, falling back to Dubai for unknown zones. */
export function localClock(timezone: string, now: Date): { date: string; hour: number } {
  const read = (zone: string) => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
    return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) % 24 };
  };
  try {
    return read(timezone || "Asia/Dubai");
  } catch {
    return read("Asia/Dubai");
  }
}

export function isQuietHour(hour: number): boolean {
  return hour < SEND_FROM_HOUR || hour >= SEND_UNTIL_HOUR;
}

/** ISO week like "2026-W53", for the weekly summary's key. */
export function isoWeekKey(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

function weekday(isoDate: string): string {
  return WEEKDAYS[new Date(`${isoDate}T12:00:00Z`).getUTCDay()];
}

/** "18 Dec", with the year only when it isn't this year. */
function shortDate(iso: string, today: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(iso.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
    timeZone: "UTC",
  });
}

function monthName(month: string): string {
  return new Date(`${month}-15T12:00:00Z`).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

const money = (minor: number, currency: string) => formatCurrency(Math.round(minor), currency, "en-AE");

/** The earliest day of transactions the alerts need: the start of last month. */
export function alertsFromDate(today: string): string {
  const [y, m] = today.split("-").map(Number);
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  return `${prev}-01`;
}

function fullLedger(snapshot: AlertsSnapshot): Ledger {
  return {
    accounts: snapshot.accounts,
    categories: snapshot.categories,
    transactions: snapshot.transactions,
    budgets: snapshot.budgets,
    recurring: snapshot.recurring,
    recurring_occurrences: snapshot.recurring_occurrences,
    user_settings: {
      ...defaultUserSettings,
      reporting_currency: normalizeCurrencyCode(snapshot.currency),
    },
  };
}

/** Your own money, as the budget and summary figures count it. */
function personalStats(snapshot: AlertsSnapshot, userId: string): Ledger {
  const stats = budgetLedger(scopeLedger(fullLedger(snapshot), "me", userId));
  return {
    ...stats,
    transactions: applyPersonalSpendingExclusion(
      stats.transactions,
      new Set(snapshot.categories.filter((c) => c.household_owned).map((c) => c.id)),
    ),
  };
}

/** Exchange rates the figures will ask for, so the server can fetch them first. */
export function alertRateNeeds(snapshot: AlertsSnapshot, userId: string): RateNeed[] {
  const currency = normalizeCurrencyCode(snapshot.currency);
  const stats = personalStats(snapshot, userId);
  const currencies = accountCurrencyMap(stats.accounts);
  const needs: RateNeed[] = [];
  for (const t of stats.transactions) {
    const from = currencies.get(t.account_id) ?? currency;
    if (from !== currency) needs.push({ from, to: currency, date: t.date });
  }
  return needs;
}

/**
 * The alerts due for one person today, before checking what was already sent.
 * Every alert has a key, so sending the same plan twice sends nothing new.
 */
export function planAlerts(
  snapshot: AlertsSnapshot,
  prefs: AlertPrefs,
  userId: string,
  today: string,
  rateLookup: RateLookupFn,
): PlannedAlert[] {
  if (!wantsAnyAlert(prefs)) return [];
  const currency = normalizeCurrencyCode(snapshot.currency);
  const options = { reportingCurrency: currency, rateLookup };
  const alerts: PlannedAlert[] = [];

  const forecast = buildIntelligentForecast(fullLedger(snapshot), today, options);
  const open = forecast.upcomingItems.filter((item) => !item.isConfirmed);
  const days = Math.min(30, Math.max(1, Math.floor(Number(prefs.upcoming_bill_days) || 3)));
  const upcomingEnd = addDaysIso(today, days);
  const oldestOverdue = addDaysIso(today, -OVERDUE_LOOKBACK_DAYS);
  const itemMoney = (item: (typeof open)[number]) =>
    money(item.expectedAmount, item.currency ?? currency);

  if (prefs.upcoming_bill_enabled) {
    // The next one per schedule: a daily schedule doesn't send a week of alerts.
    const seen = new Set<string>();
    for (const item of open) {
      if (item.scheduledDate < today || item.scheduledDate > upcomingEnd) continue;
      if (item.schedule.type === "transfer" || seen.has(item.schedule.id)) continue;
      seen.add(item.schedule.id);
      const until = Math.round(
        (Date.parse(`${item.scheduledDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000,
      );
      const when = until === 0 ? "today" : until === 1 ? "tomorrow" : `in ${until} days`;
      const income = item.schedule.type === "income";
      const approx = item.hasRange || item.schedule.amount_type !== "fixed" ? "≈ " : "";
      alerts.push({
        kind: "upcoming_bill",
        key: `upcoming_bill:${item.schedule.id}:${item.scheduledDate}`,
        period: item.scheduledDate,
        title: income ? "Income expected" : "Bill due",
        body: `${item.schedule.name}: ${approx}${itemMoney(item)}, ${income ? "expected" : "due"} ${when} (${shortDate(item.scheduledDate, today)})`,
        details: [
          `${item.schedule.name} is ${income ? "expected" : "due"} ${when}, on ${shortDate(item.scheduledDate, today)}.`,
          `Amount: ${approx}${itemMoney(item)}`,
        ],
      });
    }
  }

  if (prefs.overdue_enabled) {
    // The latest missed one per schedule, so a long gap is one alert, not thirty.
    const latest = new Map<string, (typeof open)[number]>();
    for (const item of open) {
      if (item.status !== "overdue" || item.scheduledDate < oldestOverdue) continue;
      if (item.schedule.type === "transfer") continue;
      const prev = latest.get(item.schedule.id);
      if (!prev || item.scheduledDate > prev.scheduledDate) latest.set(item.schedule.id, item);
    }
    for (const item of [...latest.values()].sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))) {
      alerts.push({
        kind: "overdue_bill",
        key: `overdue_bill:${item.schedule.id}:${item.scheduledDate}`,
        period: item.scheduledDate,
        title: "Not recorded yet",
        body: `${item.schedule.name} was due ${shortDate(item.scheduledDate, today)} and isn't recorded yet`,
        details: [
          `${item.schedule.name} was due on ${shortDate(item.scheduledDate, today)}, and no transaction is matched to it yet.`,
          `Amount: ${item.hasRange ? "≈ " : ""}${itemMoney(item)}`,
          "Record it, or mark it on the Recurring page, and this stops.",
        ],
      });
    }
  }

  const month = today.slice(0, 7);
  const stats = personalStats(snapshot, userId);
  const report = budgetReport(stats, month, month, options);

  if (prefs.budget_80_enabled || prefs.budget_100_enabled) {
    for (const row of report.rows) {
      const over = row.status === "over";
      const near = row.ratio >= NEAR_LIMIT_RATIO;
      const kind: AlertKind | null =
        over && prefs.budget_100_enabled
          ? "budget_100"
          : (near || over) && prefs.budget_80_enabled
            ? "budget_80"
            : null;
      if (!kind) continue;
      const percent = Number.isFinite(row.ratio) ? Math.floor(row.ratio * 100) : null;
      const name = row.category.name || "A category";
      const spent = `${money(row.actual, currency)} of ${money(row.budget, currency)}`;
      alerts.push({
        kind,
        key: `${kind}:${row.category.id}:${month}`,
        period: month,
        title: kind === "budget_100" ? "Over budget" : "Budget almost used",
        body:
          kind === "budget_100"
            ? `${name} is over budget: ${spent}`
            : `${name} has used ${percent ?? 100}% of its budget: ${spent}`,
        details: [
          kind === "budget_100"
            ? `${name} has gone over its budget for ${monthName(month)}.`
            : `${name} has used ${percent ?? 100}% of its budget for ${monthName(month)}.`,
          `Spent ${spent}${row.remaining >= 0 ? `, ${money(row.remaining, currency)} left` : `, ${money(-row.remaining, currency)} over`}.`,
          ...(report.estimatedCount ? ["Some amounts in other currencies use estimated rates (≈)."] : []),
        ],
      });
    }
  }

  if (prefs.weekly_digest_enabled && weekday(today) === (prefs.digest_day || "sun")) {
    const from = addDaysIso(today, -6);
    const currencies = accountCurrencyMap(stats.accounts);
    let income = 0;
    let spending = 0;
    let count = 0;
    let estimated = false;
    for (const t of stats.transactions) {
      if (t.date < from || t.date > today || t.type === "transfer") continue;
      count++;
      const c = convertTransactionToReporting(t, currencies.get(t.account_id) ?? currency, currency, rateLookup);
      estimated ||= c.estimated;
      if (t.type === "income") income += c.amount;
      else if (t.type === "expense") spending += c.amount;
    }
    const nextWeek = addDaysIso(today, 7);
    const dueSoon = new Set(
      open
        .filter((i) => i.scheduledDate >= today && i.scheduledDate <= nextWeek && i.schedule.type !== "transfer")
        .map((i) => i.schedule.id),
    ).size;
    const overdue = new Set(
      open
        .filter((i) => i.status === "overdue" && i.scheduledDate >= oldestOverdue && i.schedule.type !== "transfer")
        .map((i) => i.schedule.id),
    ).size;
    const tight = report.rows.filter((r) => r.ratio >= NEAR_LIMIT_RATIO).length;
    const approx = estimated ? "≈ " : "";
    const week = isoWeekKey(today);
    alerts.push({
      kind: "weekly_digest",
      key: `weekly_digest:${week}`,
      period: week,
      title: "Your week",
      body: `Spent ${approx}${money(spending, currency)}, earned ${approx}${money(income, currency)}. ${dueSoon} due this week${tight ? `, ${tight} ${tight === 1 ? "budget" : "budgets"} near or over` : ""}.`,
      details: [
        `${shortDate(from, today)} to ${shortDate(today, today)}`,
        `Spending: ${approx}${money(spending, currency)}`,
        `Income: ${approx}${money(income, currency)}`,
        `Transactions recorded: ${count}`,
        `Bills and income due in the next 7 days: ${dueSoon}`,
        `Recurring items not recorded yet: ${overdue}`,
        `Budgets near or over their limit this month: ${tight}`,
      ],
    });
  }

  return alerts;
}
