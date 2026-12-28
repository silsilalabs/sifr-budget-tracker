import {
  accountCurrency,
  reportingCurrency,
  type Account,
  type Ledger,
  type RecurringSchedule,
} from "./domain.ts";
import { normalizeCurrencyCode } from "./currency.ts";
import {
  convertAmountToReporting,
  defaultRateLookup,
  type RateLookupFn,
} from "./multiCurrency.ts";
import { accountBalanceAsOf } from "./netWorth.ts";
import { addDays, daysBetween, daysInMonth } from "./recurring.ts";
import {
  buildIntelligentForecast,
  monthlyMultiplier,
  type IntelligentForecast,
} from "./recurringForecast.ts";
import { budgetReport } from "./budgets.ts";
import { budgetLedger, isOffBudget } from "./offBudget.ts";
import { monthlyContributionNeeded } from "./goals.ts";

/**
 * "Until payday": how much is free to spend each day before the next salary,
 * and what one purchase would do to it. Everything here is worked out on the
 * device from the loaded ledger; nothing is saved or sent.
 */

export interface UntilPaydaySettings {
  /** Day of the month pay arrives. Null = work it out from the salary schedule. */
  paydayDay: number | null;
  /** Count savings accounts as money you can spend. */
  includeSavings: boolean;
  /** Amount (reporting-currency minor units) never to go below. */
  cushion: number;
}

export const defaultUntilPaydaySettings: UntilPaydaySettings = {
  paydayDay: null,
  includeSavings: true,
  cushion: 0,
};

export type PaydaySource = "salary" | "setting" | "guess";

export interface UntilPaydayAccountLine {
  account: Account;
  /** Balance in reporting currency; for a credit card, what you owe (positive). */
  amount: number;
  kind: "cash" | "card";
}

export interface UntilPaydayBillLine {
  scheduleId: string;
  name: string;
  date: string;
  amount: number;
  low: number;
  high: number;
  kind: "expense" | "transfer";
  /** Was due before today and isn't marked paid yet. */
  overdue: boolean;
}

export interface UntilPaydayGoalLine {
  goalId: string;
  name: string;
  amount: number;
  /** "held": already saved in a counted account; "planned": due before payday. */
  kind: "held" | "planned";
}

export interface BudgetCategoryLeft {
  categoryId: string;
  name: string;
  remaining: number;
}

export interface UntilPaydayBudgetView {
  /** What is left across this month's budgets (negative when over). */
  left: number;
  daysLeft: number;
  daily: number;
  /** More was spent this month outside budgets than inside them. */
  mostlyUnbudgeted: boolean;
  byCategory: Record<string, BudgetCategoryLeft>;
}

export interface UntilPaydaySummary {
  today: string;
  currency: string;
  payday: string;
  paydaySource: PaydaySource;
  /** The salary schedule payday came from, if any. */
  salaryName: string | null;
  /** Expected salary on payday, in reporting currency (0 when unknown). */
  expectedPay: number;
  daysLeft: number;
  accounts: UntilPaydayAccountLine[];
  cash: number;
  cardsOwed: number;
  /** Net outflow already recorded for dates between today and payday. */
  recordedAhead: number;
  bills: UntilPaydayBillLine[];
  billsTotal: number;
  goals: UntilPaydayGoalLine[];
  goalsHeld: number;
  goalsPlanned: number;
  cushion: number;
  /** cash - cards - recorded ahead - bills - goals - cushion. Can be negative. */
  free: number;
  /** free / daysLeft, rounded down to a whole unit; 0 when free is not positive. */
  daily: number;
  /** Typical everyday spending per day (last 60 days), or null with too little history. */
  usualDay: number | null;
  /** Accounts or bills left out because no exchange rate was available. */
  missingRates: string[];
  estimatedFx: boolean;
  budget: UntilPaydayBudgetView | null;
}

export type PurchaseVerdict = "yes" | "tight" | "goals" | "notYet";

export interface PurchaseCheck {
  price: number;
  verdict: PurchaseVerdict;
  freeAfter: number;
  dailyAfter: number;
  /** How far the purchase is from being covered (positive), for goals / notYet. */
  shortBy: number;
  /** For notYet: the first day the purchase would fit (payday), or null if pay won't cover it. */
  possibleOn: string | null;
  /** usualDay - dailyAfter when tight. */
  belowUsualBy: number;
  budget: {
    leftAfter: number;
    dailyAfter: number;
    /** The picked category's budget after the purchase. */
    category: { name: string; remainingAfter: number } | null;
    /** A category was picked but it has no budget this month. */
    categoryUnbudgeted: boolean;
  } | null;
}

const USUAL_WINDOW_DAYS = 60;
/** Unpaid bills this many days overdue still count; older ones are likely paid but unmatched. */
const OVERDUE_DAYS = 14;
const MIN_HISTORY_DAYS = 14;
const DAYS_PER_MONTH = 30.4375;

/** Floors to a whole currency unit (100 minor units). */
const wholeUnits = (minor: number) => Math.floor(minor / 100) * 100;

/** The next date after `todayIso` that falls on `day` (clamped to short months). */
export function nextPaydayOnDay(todayIso: string, day: number): string {
  const d = Math.min(31, Math.max(1, Math.round(day)));
  let year = Number(todayIso.slice(0, 4));
  let month = Number(todayIso.slice(5, 7));
  for (let i = 0; i < 3; i++) {
    const clamped = Math.min(d, daysInMonth(year, month));
    const iso = `${year}-${String(month).padStart(2, "0")}-${String(clamped).padStart(2, "0")}`;
    if (iso > todayIso) return iso;
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return addDays(todayIso, 30);
}

function firstOfNextMonth(todayIso: string): string {
  let year = Number(todayIso.slice(0, 4));
  let month = Number(todayIso.slice(5, 7)) + 1;
  if (month > 12) {
    month = 1;
    year += 1;
  }
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

function countsAsCash(account: Account, settings: UntilPaydaySettings): boolean {
  if (isOffBudget(account) || account.is_loan || account.household_owned) return false;
  if (account.type === "current" || account.type === "cash" || account.type === "other") return true;
  if (account.type === "savings") return settings.includeSavings;
  return false;
}

function countsAsCard(account: Account): boolean {
  return (
    account.type === "credit_card" &&
    !isOffBudget(account) &&
    !account.is_loan &&
    !account.household_owned
  );
}

export function buildUntilPayday(
  ledger: Ledger,
  todayIso: string,
  settings: UntilPaydaySettings = defaultUntilPaydaySettings,
  options?: {
    rateLookup?: RateLookupFn;
    forecast?: IntelligentForecast;
  },
): UntilPaydaySummary {
  const rateLookup = options?.rateLookup ?? defaultRateLookup;
  const currency = normalizeCurrencyCode(reportingCurrency(ledger));
  const accountsById = new Map(ledger.accounts.map((a) => [a.id, a]));
  const missingRates: string[] = [];
  let estimatedFx = false;
  const toRep = (amount: number, from: string, label: string, date = todayIso) => {
    const conv = convertAmountToReporting(amount, from, currency, date, rateLookup);
    if (conv.unavailable) {
      if (!missingRates.includes(label)) missingRates.push(label);
      return null;
    }
    if (conv.estimated) estimatedFx = true;
    return conv.amount;
  };

  const cashIds = new Set<string>();
  const cardIds = new Set<string>();
  const accounts: UntilPaydayAccountLine[] = [];
  const cashBalanceById = new Map<string, number>();
  let cash = 0;
  let cardsOwed = 0;
  for (const account of ledger.accounts) {
    const isCash = countsAsCash(account, settings);
    const isCard = !isCash && countsAsCard(account);
    if (!isCash && !isCard) continue;
    const own = accountBalanceAsOf(account, ledger.transactions, todayIso);
    const amount = toRep(own, accountCurrency(account), account.name);
    if (amount === null) continue;
    if (isCash) {
      cashIds.add(account.id);
      cashBalanceById.set(account.id, amount);
      cash += amount;
      accounts.push({ account, amount, kind: "cash" });
    } else {
      cardIds.add(account.id);
      const owed = Math.max(0, -amount);
      cardsOwed += owed;
      if (owed > 0) accounts.push({ account, amount: owed, kind: "card" });
    }
  }

  const forecast = options?.forecast ?? buildIntelligentForecast(ledger, todayIso, { reportingCurrency: currency, rateLookup });
  const scheduleCurrency = (s: RecurringSchedule) =>
    normalizeCurrencyCode(s.currency ?? accountCurrency(accountsById.get(s.account_id)));

  // Payday: an explicit day wins, then the biggest salary, then a guess.
  let payday = "";
  let paydaySource: PaydaySource = "guess";
  let salaryName: string | null = null;
  let expectedPay = 0;
  const incomeSchedules = (ledger.recurring ?? []).filter((s) => {
    if (s.status !== "active" || s.type !== "income") return false;
    if (s.end_date && s.end_date <= todayIso) return false;
    const acc = accountsById.get(s.account_id);
    return Boolean(acc && !isOffBudget(acc));
  });
  let salary: RecurringSchedule | null = null;
  let salaryMonthly = -1;
  for (const s of incomeSchedules) {
    const monthly = (toRep(s.amount, scheduleCurrency(s), s.name) ?? 0) * monthlyMultiplier(s.frequency);
    if (monthly > salaryMonthly) {
      salary = s;
      salaryMonthly = monthly;
    }
  }
  const salaryItem = salary
    ? forecast.upcomingItems
        .filter((it) => it.schedule.id === salary!.id && !it.isConfirmed && it.predictedDate > todayIso)
        .sort((a, b) => a.predictedDate.localeCompare(b.predictedDate))[0]
    : undefined;
  if (settings.paydayDay) {
    payday = nextPaydayOnDay(todayIso, settings.paydayDay);
    paydaySource = "setting";
  } else if (salaryItem) {
    payday = salaryItem.predictedDate;
    paydaySource = "salary";
  } else {
    payday = firstOfNextMonth(todayIso);
  }
  if (salary) {
    salaryName = salary.name;
    const item = salaryItem ?? forecast.upcomingItems.find((it) => it.schedule.id === salary!.id && !it.isConfirmed);
    expectedPay = toRep(item?.expectedAmount ?? salary.amount, scheduleCurrency(salary), salary.name) ?? 0;
  }
  const daysLeft = Math.max(1, daysBetween(todayIso, payday));

  // Goals: money already saved in counted accounts, and what is due before payday.
  const goals: UntilPaydayGoalLine[] = [];
  const goalScheduleIds = new Map<string, { id: string; name: string }>();
  const heldByAccount = new Map<string, number>();
  let goalsHeld = 0;
  let goalsPlanned = 0;
  for (const g of ledger.goals ?? []) {
    if (g.status !== "active") continue;
    if (g.recurring_schedule_id) goalScheduleIds.set(g.recurring_schedule_id, { id: g.id, name: g.name });
    if (g.account_id && cashIds.has(g.account_id) && g.current_amount > 0) {
      const room = Math.max(0, (cashBalanceById.get(g.account_id) ?? 0) - (heldByAccount.get(g.account_id) ?? 0));
      const held = Math.min(g.current_amount, room);
      if (held > 0) {
        heldByAccount.set(g.account_id, (heldByAccount.get(g.account_id) ?? 0) + held);
        goalsHeld += held;
        goals.push({ goalId: g.id, name: g.name, amount: held, kind: "held" });
      }
    }
    if (!g.recurring_schedule_id && g.target_date && g.current_amount < g.target_amount) {
      const monthly = monthlyContributionNeeded(g, todayIso) ?? 0;
      const due = Math.round((monthly * daysLeft) / DAYS_PER_MONTH);
      if (due > 0) {
        goalsPlanned += due;
        goals.push({ goalId: g.id, name: g.name, amount: due, kind: "planned" });
      }
    }
  }

  // Bills and transfers still to go out before payday.
  const bills: UntilPaydayBillLine[] = [];
  let billsTotal = 0;
  for (const it of forecast.upcomingItems) {
    if (it.isConfirmed || it.predictedDate >= payday) continue;
    const overdue = it.scheduledDate < todayIso;
    if (overdue && it.scheduledDate < addDays(todayIso, -OVERDUE_DAYS)) continue;
    const s = it.schedule;
    if (s.type === "income") continue;
    const fromCounted = cashIds.has(s.account_id) || cardIds.has(s.account_id);
    if (!fromCounted) continue;
    const curr = it.currency ?? scheduleCurrency(s);
    const amount = toRep(it.expectedAmount, curr, s.name);
    if (amount === null) continue;
    const goal = goalScheduleIds.get(s.id);
    if (goal) {
      goalsPlanned += amount;
      goals.push({ goalId: goal.id, name: goal.name, amount, kind: "planned" });
      continue;
    }
    if (s.type === "transfer") {
      const to = s.to_account_id ?? null;
      // Moving money between counted accounts, or paying a card already counted as owed.
      if (to && (cashIds.has(to) || cardIds.has(to))) continue;
    }
    const low = toRep(it.lowAmount, curr, s.name) ?? amount;
    const high = toRep(it.highAmount, curr, s.name) ?? amount;
    billsTotal += amount;
    bills.push({
      scheduleId: s.id,
      name: s.name,
      date: it.predictedDate < todayIso ? todayIso : it.predictedDate,
      amount,
      low,
      high,
      kind: s.type === "transfer" ? "transfer" : "expense",
      overdue,
    });
  }
  bills.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);

  // Transactions already recorded for a later date before payday (such as a bill
  // confirmed ahead of time) are not in today's balances yet: hold back their net outflow.
  const dayBeforePayday = addDays(payday, -1);
  let laterRecorded = 0;
  if (dayBeforePayday > todayIso) {
    for (const account of ledger.accounts) {
      if (!cashIds.has(account.id) && !cardIds.has(account.id)) continue;
      const change = accountBalanceAsOf(account, ledger.transactions, dayBeforePayday)
        - accountBalanceAsOf(account, ledger.transactions, todayIso);
      if (change) laterRecorded += toRep(change, accountCurrency(account), account.name) ?? 0;
    }
  }
  const recordedAhead = Math.max(0, -laterRecorded);

  const cushion = Math.max(0, Math.round(settings.cushion || 0));
  const free = cash - cardsOwed - recordedAhead - billsTotal - goalsHeld - goalsPlanned - cushion;
  const daily = free > 0 ? wholeUnits(free / daysLeft) : 0;

  return {
    today: todayIso,
    currency,
    payday,
    paydaySource,
    salaryName,
    expectedPay,
    daysLeft,
    accounts,
    cash,
    cardsOwed,
    recordedAhead,
    bills,
    billsTotal,
    goals,
    goalsHeld,
    goalsPlanned,
    cushion,
    free,
    daily,
    usualDay: usualDailySpend(ledger, todayIso, new Set([...cashIds, ...cardIds]), currency, rateLookup),
    missingRates,
    estimatedFx,
    budget: budgetView(ledger, todayIso, currency, rateLookup),
  };
}

/**
 * Typical everyday spending per day: expenses from counted accounts over the
 * last 60 days, leaving out bills matched to recurring schedules and the
 * largest 5% of purchases (one-offs). Null with under 14 days of history.
 */
export function usualDailySpend(
  ledger: Ledger,
  todayIso: string,
  accountIds: ReadonlySet<string>,
  currency: string,
  rateLookup: RateLookupFn = defaultRateLookup,
): number | null {
  const from = addDays(todayIso, -USUAL_WINDOW_DAYS);
  const recurringTx = new Set((ledger.recurring_occurrences ?? []).map((o) => o.transaction_id));
  const accountsById = new Map(ledger.accounts.map((a) => [a.id, a]));
  const amounts: number[] = [];
  let earliest: string | null = null;
  for (const t of ledger.transactions) {
    if (!accountIds.has(t.account_id) || t.date >= todayIso) continue;
    const acc = accountsById.get(t.account_id);
    if (!acc || t.date < acc.opening_date) continue;
    if (earliest === null || t.date < earliest) earliest = t.date;
    if (t.type !== "expense" || t.date < from || recurringTx.has(t.id)) continue;
    const conv = convertAmountToReporting(t.amount, accountCurrency(acc), currency, t.date, rateLookup);
    if (conv.unavailable || conv.amount <= 0) continue;
    amounts.push(conv.amount);
  }
  if (earliest === null) return null;
  const historyDays = Math.min(USUAL_WINDOW_DAYS, daysBetween(earliest < from ? from : earliest, todayIso));
  if (historyDays < MIN_HISTORY_DAYS) return null;
  amounts.sort((a, b) => a - b);
  const keep = amounts.slice(0, amounts.length - Math.floor(amounts.length * 0.05));
  const total = keep.reduce((sum, a) => sum + a, 0);
  return Math.round(total / historyDays);
}

function budgetView(
  ledger: Ledger,
  todayIso: string,
  currency: string,
  rateLookup: RateLookupFn,
): UntilPaydayBudgetView | null {
  if (!(ledger.budgets ?? []).length) return null;
  const month = todayIso.slice(0, 7);
  const report = budgetReport(budgetLedger(ledger), month, month, { reportingCurrency: currency, rateLookup });
  if (!report.rows.length) return null;
  const byCategory: Record<string, BudgetCategoryLeft> = {};
  let left = 0;
  for (const row of report.rows) {
    left += row.remaining;
    byCategory[row.category.id] = { categoryId: row.category.id, name: row.category.name, remaining: row.remaining };
  }
  const year = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  const daysLeft = daysInMonth(year, m) - Number(todayIso.slice(8, 10)) + 1;
  return {
    left,
    daysLeft,
    daily: left > 0 ? wholeUnits(left / daysLeft) : 0,
    mostlyUnbudgeted: report.unbudgeted > report.totalActual,
    byCategory,
  };
}

/** What buying something for `price` (reporting-currency minor units) does. */
export function checkPurchase(
  summary: UntilPaydaySummary,
  price: number,
  categoryId?: string | null,
): PurchaseCheck {
  const p = Math.max(0, Math.round(price));
  const freeAfter = summary.free - p;
  const dailyAfter = freeAfter > 0 ? wholeUnits(freeAfter / summary.daysLeft) : 0;
  const goalsPool = summary.goalsHeld + summary.goalsPlanned;
  let verdict: PurchaseVerdict;
  let shortBy = 0;
  let possibleOn: string | null = null;
  let belowUsualBy = 0;
  if (freeAfter >= 0) {
    if (summary.usualDay !== null && dailyAfter < summary.usualDay) {
      verdict = "tight";
      belowUsualBy = summary.usualDay - dailyAfter;
    } else {
      verdict = "yes";
    }
  } else if (freeAfter + goalsPool >= 0) {
    verdict = "goals";
    shortBy = -freeAfter;
  } else {
    verdict = "notYet";
    shortBy = -freeAfter;
    if (summary.expectedPay > 0 && freeAfter + summary.expectedPay >= 0) possibleOn = summary.payday;
  }

  let budget: PurchaseCheck["budget"] = null;
  if (summary.budget) {
    const row = categoryId ? summary.budget.byCategory[categoryId] : undefined;
    const categoryUnbudgeted = Boolean(categoryId && !row);
    const leftAfter = categoryUnbudgeted ? summary.budget.left : summary.budget.left - p;
    budget = {
      leftAfter,
      dailyAfter: leftAfter > 0 ? wholeUnits(leftAfter / summary.budget.daysLeft) : 0,
      category: row ? { name: row.name, remainingAfter: row.remaining - p } : null,
      categoryUnbudgeted,
    };
  }

  return { price: p, verdict, freeAfter, dailyAfter, shortBy, possibleOn, belowUsualBy, budget };
}

/** Reads saved settings, falling back to the defaults for anything missing or invalid. */
export function parseUntilPaydaySettings(raw: unknown): UntilPaydaySettings {
  if (!raw || typeof raw !== "object") return { ...defaultUntilPaydaySettings };
  const r = raw as Record<string, unknown>;
  const day = typeof r.paydayDay === "number" && Number.isInteger(r.paydayDay) && r.paydayDay >= 1 && r.paydayDay <= 31
    ? r.paydayDay
    : null;
  const cushion = typeof r.cushion === "number" && Number.isFinite(r.cushion) && r.cushion >= 0
    ? Math.min(Math.round(r.cushion), 100_000_000_000)
    : 0;
  return {
    paydayDay: day,
    includeSavings: typeof r.includeSavings === "boolean" ? r.includeSavings : true,
    cushion,
  };
}
