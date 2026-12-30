import assert from "node:assert/strict";
import test from "node:test";
import type { Account, Transaction } from "../src/domain.ts";
import {
  BALANCE_ADJUSTMENT_PAYEE,
  balanceAdjustment,
  checkBalance,
  closingFromRows,
  csvClosing,
  transactionsAfterImport,
} from "../src/reconcile.ts";
import { guessCsvColumns } from "../src/csv.ts";
import { buildPreset, resolvePreset } from "../src/csvPresets.ts";

const account = (extra: Partial<Account> = {}): Account =>
  ({ id: "a", name: "Current", type: "current", opening_balance: 100_00, opening_date: "2026-06-01", color: "#000", currency: "AED", ...extra }) as Account;
const tx = (id: string, extra: Partial<Transaction>): Transaction =>
  ({ id, type: "expense", amount: 10_00, account_id: "a", to_account_id: null, category_id: null,
    date: "2026-06-10", payee: "Shop", notes: "", ...extra }) as Transaction;

test("the check compares the bank with the balance at the end of that day", () => {
  const txs = [tx("1", {}), tx("2", { date: "2026-06-20", amount: 5_00 })];
  // 100 - 10 by the 15th; the later 5 is left out.
  const c = checkBalance(account(), txs, 85_00, "2026-06-15");
  assert.equal(c.appBalance, 90_00);
  assert.equal(c.difference, -5_00);
  const adj = balanceAdjustment(account(), c, "note")!;
  assert.equal(adj.type, "expense");
  assert.equal(adj.amount, 5_00);
  assert.equal(adj.date, "2026-06-15");
  assert.equal(adj.payee, BALANCE_ADJUSTMENT_PAYEE);
  assert.equal(adj.category_id, null);
  assert.equal(adj.original_currency, "AED");
  // With the adjustment saved, the same check matches.
  const after = [...txs, { ...adj, id: "adj" } as Transaction];
  assert.equal(checkBalance(account(), after, 85_00, "2026-06-15").difference, 0);
});

test("money missing from the app becomes income, and a match needs nothing", () => {
  const c = checkBalance(account(), [], 120_00, "2026-07-01");
  assert.equal(balanceAdjustment(account(), c)!.type, "income");
  assert.equal(balanceAdjustment(account(), checkBalance(account(), [], 100_00, "2026-07-01")), null);
});

test("a date before the stored balance walks back through earlier transactions", () => {
  const txs = [tx("1", { date: "2026-05-20", amount: 30_00 })];
  // Opening 100 at the start of 1 June already includes the 30 spent on 20 May.
  assert.equal(checkBalance(account(), txs, 0, "2026-05-10").appBalance, 130_00);
});

test("credit card debt is a negative balance", () => {
  const card = account({ type: "credit_card", opening_balance: -500_00 });
  const c = checkBalance(card, [tx("1", { amount: 100_00 })], -650_00, "2026-06-30");
  assert.equal(c.appBalance, -600_00);
  assert.equal(balanceAdjustment(card, c)!.type, "expense");
});

test("the balance after an import counts new rows and changed transfers", () => {
  const existing = [tx("1", { account_id: "b", amount: 20_00 })];
  const paired = [{ ...existing[0], type: "transfer" as const, to_account_id: "a" }];
  const creates = [{ ...tx("x", { amount: 5_00 }), id: undefined } as never];
  const after = transactionsAfterImport(existing, creates, paired);
  assert.equal(checkBalance(account(), after, 0, "2026-06-30").appBalance, 115_00);
});

test("the newest running balance wins whichever way the file is sorted", () => {
  const oldestFirst = [
    { date: "2026-06-01", balance: 10 },
    { date: "2026-06-03", balance: 20 },
    { date: "2026-06-03", balance: 25 },
  ];
  assert.deepEqual(closingFromRows(oldestFirst), { date: "2026-06-03", balance: 25 });
  assert.deepEqual(closingFromRows([...oldestFirst].reverse()), { date: "2026-06-03", balance: 25 });
  assert.equal(closingFromRows([{ date: "2026-06-01", balance: null }]), null);
});

test("a CSV balance column gives the closing balance", () => {
  const rows = [
    ["03/06/2026", "Shop", "-10.00", "1,190.00"],
    ["01/06/2026", "Salary", "1200.00", "1,200.00"],
    ["", "", "", ""],
  ];
  const options = { date: 0, balance: 3, dateFormat: "DMY" as const, decimal: "." as const };
  assert.deepEqual(csvClosing(rows, options, "AED"), { date: "2026-06-03", balance: 1190_00 });
  assert.equal(csvClosing(rows, { ...options, balance: -1 }, "AED"), null);
});

test("a balance column is guessed and kept in presets", () => {
  const headers = ["Date", "Description", "Amount", "Running Balance"];
  assert.equal(guessCsvColumns(headers).balance, 3);
  const preset = buildPreset({
    name: "Bank", delimiter: ",", header: true, skip: 0, firstRow: headers,
    options: { date: 0, payee: 1, notes: -1, category: -1, amount: 2, debit: -1, credit: -1, currency: -1, balance: 3, split: false, flip: false, decimal: ".", dateFormat: "DMY" },
  });
  assert.equal(preset.columns.balance?.name, "Running Balance");
  assert.equal(resolvePreset(preset, headers.join(",") + "\n").options.balance, 3);
});

test("a day before the typed balance can't take an adjustment", () => {
  // Typed balance: 100 at the end of 31 May (stored as opening 1 June).
  const before = checkBalance(account(), [], 85_00, "2026-05-15");
  assert.equal(before.beforeAnchor, true);
  assert.equal(balanceAdjustment(account(), before), null);
  const onAnchorDay = checkBalance(account(), [], 85_00, "2026-06-01");
  assert.equal(onAnchorDay.beforeAnchor, false);
  const adj = balanceAdjustment(account(), onAnchorDay)!;
  const after = [{ ...adj, id: "adj" } as Transaction];
  assert.equal(checkBalance(account(), after, 85_00, "2026-06-01").difference, 0);
  // No typed balance: any day works.
  const plain = account({ opening_balance: 0, opening_date: "1970-01-01" });
  assert.equal(checkBalance(plain, [], 5_00, "2020-01-01").beforeAnchor, false);
});

test("a file with every row on one day gives no closing balance", () => {
  const rows = [
    { date: "2026-06-03", balance: 80 },
    { date: "2026-06-03", balance: 90 },
  ];
  assert.equal(closingFromRows(rows), null);
  assert.deepEqual(closingFromRows([rows[0]]), { date: "2026-06-03", balance: 80 });
});
