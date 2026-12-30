/*
 * Matching an account to what the bank says it holds.
 *
 * The bank gives a balance at the end of a day. The app works out its own
 * balance for the end of that day, and the difference is what is missing (or
 * doubled up) in the app. Fixing it adds one "Balance adjustment" transaction
 * on that day, so later balances move with it and nothing older is rewritten.
 */
import { csvAmount, csvDate, type CsvOptions, type ImportTransaction } from "./csv.ts";
import {
  accountCurrency,
  hasBalanceAnchor,
  type Account,
  type Transaction,
} from "./domain.ts";
import { accountBalanceAsOf } from "./netWorth.ts";

/** The payee every adjustment gets, so they are easy to find in Activity. */
export const BALANCE_ADJUSTMENT_PAYEE = "Balance adjustment";

/**
 * The first day an adjustment can be dated. Before the balance the person
 * typed for the account, that balance decides: a transaction there only moves
 * older history, never the balance on or after it. Null when there is no
 * typed balance (the account is just the sum of its transactions).
 */
export function earliestAdjustmentDate(account: Account): string | null {
  return hasBalanceAnchor(account) ? account.opening_date : null;
}

export interface BalanceCheck {
  /** What the app shows at the end of `date`, in the account's minor units. */
  appBalance: number;
  /** What the bank says, in the same units. */
  bankBalance: number;
  /** bankBalance - appBalance: positive means the app is missing money in. */
  difference: number;
  date: string;
  /** The day is before the account's typed balance, so an adjustment can't fix it. */
  beforeAnchor: boolean;
}

export function checkBalance(
  account: Account,
  transactions: readonly Transaction[],
  bankBalance: number,
  date: string,
): BalanceCheck {
  const appBalance = accountBalanceAsOf(account, transactions, date);
  const earliest = earliestAdjustmentDate(account);
  return {
    appBalance,
    bankBalance,
    difference: bankBalance - appBalance,
    date,
    beforeAnchor: earliest !== null && date < earliest,
  };
}

/**
 * The transaction that closes the gap, or null when the balances already
 * match. Money in for a positive difference, money out for a negative one.
 * It has no category: it is a correction, not spending the person chose.
 */
export function balanceAdjustment(
  account: Account,
  check: BalanceCheck,
  note = "",
): ImportTransaction | null {
  if (!check.difference || check.beforeAnchor) return null;
  const currency = accountCurrency(account);
  const amount = Math.abs(check.difference);
  return {
    type: check.difference > 0 ? "income" : "expense",
    amount,
    account_id: account.id,
    to_account_id: null,
    category_id: null,
    date: check.date,
    payee: BALANCE_ADJUSTMENT_PAYEE,
    notes: note,
    original_amount: amount,
    original_currency: currency,
    fx_rate: 1,
    fx_rate_date: check.date,
    fx_source: "same_currency",
    fx_status: "exact",
  };
}

/**
 * The ledger's transactions as they will be once an import is saved: rows
 * that turn existing transactions into transfers replace them, and new rows
 * are added (with ids that can't clash).
 */
export function transactionsAfterImport(
  existing: readonly Transaction[],
  creates: readonly ImportTransaction[],
  paired: readonly Transaction[] = [],
): Transaction[] {
  const byId = new Map(paired.map((t) => [t.id, t]));
  return [
    ...existing.map((t) => byId.get(t.id) ?? t),
    ...creates.map((t, i) => ({ ...t, id: `__import-${i}` })),
  ];
}

export interface StatementClosing {
  /** Signed, in the account's minor units. */
  balance: number;
  /** The day the balance is for (the end of that day). */
  date: string;
}

/**
 * The newest running balance in a bank file, if it has one. Files list rows
 * oldest first or newest first; the row with the latest date wins, and among
 * rows on that day the one at the end of the file's own order. When every
 * row is on one day the order can't be told, so there is no answer then
 * (unless there is only one row) and the person types the balance.
 */
export function closingFromRows(
  rows: readonly { date: string; balance: number | null }[],
): StatementClosing | null {
  const withBalance = rows.filter(
    (r): r is { date: string; balance: number } => r.balance !== null && !!r.date,
  );
  if (!withBalance.length) return null;
  const first = withBalance[0].date;
  const last = withBalance[withBalance.length - 1].date;
  if (first === last && withBalance.length > 1) return null;
  const newestFirst = first > last;
  const latest = withBalance.reduce((max, r) => (r.date > max ? r.date : max), first);
  const sameDay = withBalance.filter((r) => r.date === latest);
  const pick = newestFirst ? sameDay[0] : sameDay[sameDay.length - 1];
  return { balance: pick.balance, date: pick.date };
}

/** The closing balance of a CSV with a mapped balance column, or null. */
export function csvClosing(
  rows: readonly string[][],
  options: Pick<CsvOptions, "balance" | "date" | "dateFormat" | "decimal">,
  currency: string,
): StatementClosing | null {
  const col = options.balance ?? -1;
  if (col < 0 || options.date < 0) return null;
  const parsed: { date: string; balance: number | null }[] = [];
  for (const row of rows) {
    const rawBalance = (row[col] ?? "").trim();
    const rawDate = (row[options.date] ?? "").trim();
    if (!rawBalance || !rawDate) continue;
    try {
      parsed.push({
        date: csvDate(rawDate, options.dateFormat),
        balance: csvAmount(rawBalance, options.decimal, currency),
      });
    } catch {
      // A row the importer also rejects; it can't give a balance either.
    }
  }
  return closingFromRows(parsed);
}
