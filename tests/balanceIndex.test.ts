import assert from "node:assert/strict";
import test from "node:test";
import { accountDelta, balance, startingBalance, type Account, type Transaction } from "../src/domain.ts";
import { cachedDateTimeFormat, cachedNumberFormat } from "../src/intlCache.ts";
import { accountBalanceAsOf, accountLastActivityDate } from "../src/netWorth.ts";

const account = (id: string, opening_date = "2026-06-01", opening_balance = 10_000): Account =>
  ({ id, name: id, type: "current", opening_balance, opening_date, color: "#000" }) as Account;
const tx = (id: string, extra: Partial<Transaction>): Transaction =>
  ({ id, type: "expense", amount: 100, account_id: "a", to_account_id: null, category_id: null,
    date: "2026-07-01", payee: "", notes: "", ...extra }) as Transaction;

const txs: Transaction[] = [
  tx("1", { amount: 500 }),
  tx("2", { type: "income", amount: 2000, date: "2026-05-01" }),
  tx("3", { type: "transfer", amount: 300, account_id: "a", to_account_id: "b", date: "2026-08-01" }),
  tx("4", { type: "transfer", amount: 700, to_amount: 650, account_id: "b", to_account_id: "a" }),
  tx("5", { account_id: "c", amount: 900 }),
];
const naive = (acc: Account, list: Transaction[]) =>
  list.reduce((sum, t) => (t.date >= acc.opening_date ? sum + accountDelta(t, acc.id) : sum), acc.opening_balance);

test("balances read from the per-account index match a full scan", () => {
  for (const acc of [account("a"), account("b"), account("c"), account("none")]) {
    assert.equal(balance(acc, txs), naive(acc, txs));
    assert.equal(
      startingBalance(acc, txs),
      txs.reduce((s, t) => (t.date < acc.opening_date ? s - accountDelta(t, acc.id) : s), acc.opening_balance),
    );
    for (const asOf of ["2026-04-01", "2026-07-15", "2027-01-01"]) {
      assert.equal(
        accountBalanceAsOf(acc, txs, asOf),
        asOf >= acc.opening_date
          ? txs.reduce((s, t) => (t.date >= acc.opening_date && t.date <= asOf ? s + accountDelta(t, acc.id) : s), acc.opening_balance)
          : txs.reduce((s, t) => (t.date > asOf && t.date < acc.opening_date ? s - accountDelta(t, acc.id) : s), acc.opening_balance),
      );
    }
  }
  assert.equal(accountLastActivityDate(account("b"), txs, "2027-01-01"), "2026-08-01");
});

test("a transaction list that grows in place is indexed again", () => {
  const list = [...txs];
  const a = account("a");
  const before = balance(a, list);
  list.push(tx("6", { amount: 50 }));
  assert.equal(balance(a, list), before - 50);
});

test("cached formatters are reused and format like new ones", () => {
  const opts = { style: "currency", currency: "AED", currencyDisplay: "code" } as const;
  assert.equal(cachedNumberFormat("en-AE", opts), cachedNumberFormat("en-AE", { ...opts }));
  assert.equal(cachedNumberFormat("en-AE", opts).format(12.5), new Intl.NumberFormat("en-AE", opts).format(12.5));
  const d = { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit", day: "2-digit" } as const;
  const at = new Date("2026-12-27T21:30:00Z");
  assert.equal(cachedDateTimeFormat("en-CA", d).format(at), "2026-12-28");
  assert.notEqual(cachedDateTimeFormat("en-CA", d), cachedDateTimeFormat("en-GB", d));
});
