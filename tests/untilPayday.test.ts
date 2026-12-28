import assert from "node:assert/strict";
import test from "node:test";
import {
  emptyLedger,
  type Account,
  type Ledger,
  type RecurringSchedule,
  type SavingsGoal,
  type Transaction,
} from "../src/domain.ts";
import {
  buildUntilPayday,
  checkPurchase,
  defaultUntilPaydaySettings,
  nextPaydayOnDay,
  parseUntilPaydaySettings,
  usualDailySpend,
  type UntilPaydaySummary,
} from "../src/untilPayday.ts";

const TODAY = "2026-06-15";

function account(over: Partial<Account> & Pick<Account, "id" | "type">): Account {
  return {
    name: over.id,
    opening_balance: 0,
    opening_date: "2026-01-01",
    color: "#1d5b48",
    ...over,
  } as Account;
}

function schedule(over: Partial<RecurringSchedule> & Pick<RecurringSchedule, "id">): RecurringSchedule {
  return {
    name: over.id,
    type: "expense",
    amount: 10_000,
    amount_type: "fixed",
    account_id: "cur",
    to_account_id: null,
    category_id: null,
    frequency: "monthly",
    start_date: "2026-01-01",
    end_date: null,
    status: "active",
    notes: "",
    ...over,
  };
}

function goal(over: Partial<SavingsGoal> & Pick<SavingsGoal, "id">): SavingsGoal {
  return {
    name: over.id,
    target_amount: 1_000_000,
    current_amount: 0,
    target_date: null,
    account_id: null,
    recurring_schedule_id: null,
    color: "#1d5b48",
    kind: "savings",
    status: "active",
    notes: "",
    ...over,
  };
}

function tx(over: Partial<Transaction> & Pick<Transaction, "id" | "amount" | "date">): Transaction {
  return {
    type: "expense",
    account_id: "cur",
    to_account_id: null,
    category_id: null,
    payee: "",
    notes: "",
    ...over,
  };
}

function baseLedger(over: Partial<Ledger> = {}): Ledger {
  return {
    ...emptyLedger,
    accounts: [
      account({ id: "cur", type: "current", opening_balance: 1_000_000 }),
      account({ id: "sav", type: "savings", opening_balance: 500_000 }),
      account({ id: "card", type: "credit_card", opening_balance: -100_000 }),
      account({ id: "off", type: "current", opening_balance: 9_999_900, off_budget: true }),
    ],
    recurring: [
      schedule({ id: "salary", name: "Salary", type: "income", amount: 1_500_000, start_date: "2026-01-27" }),
      schedule({ id: "rent", name: "Rent", amount: 400_000, start_date: "2026-01-20" }),
      schedule({ id: "phone", name: "Phone", amount: 20_000, start_date: "2026-01-28" }),
      schedule({ id: "to-sav", name: "To savings", type: "transfer", amount: 50_000, to_account_id: "sav", start_date: "2026-01-18" }),
      schedule({ id: "card-pay", name: "Card payment", type: "transfer", amount: 100_000, to_account_id: "card", start_date: "2026-01-25" }),
      schedule({ id: "trip-save", name: "Trip saving", type: "transfer", amount: 30_000, to_account_id: "sav", start_date: "2026-01-22" }),
      schedule({ id: "from-off", name: "Off bill", amount: 70_000, account_id: "off", start_date: "2026-01-16" }),
    ],
    goals: [goal({ id: "trip", name: "Trip", account_id: "sav", current_amount: 200_000, recurring_schedule_id: "trip-save" })],
    ...over,
  };
}

test("works out payday, cash, bills and goals from Sifr's own data", () => {
  const s = buildUntilPayday(baseLedger(), TODAY);
  assert.equal(s.payday, "2026-06-27");
  assert.equal(s.paydaySource, "salary");
  assert.equal(s.salaryName, "Salary");
  assert.equal(s.expectedPay, 1_500_000);
  assert.equal(s.daysLeft, 12);
  assert.equal(s.cash, 1_500_000, "current + savings, off-budget left out");
  assert.equal(s.cardsOwed, 100_000);
  assert.deepEqual(s.bills.map((b) => b.name), ["Rent"], "transfers between counted accounts and bills after payday are skipped");
  assert.equal(s.billsTotal, 400_000);
  assert.equal(s.goalsHeld, 200_000);
  assert.equal(s.goalsPlanned, 30_000);
  assert.equal(s.free, 1_500_000 - 100_000 - 400_000 - 230_000);
  assert.equal(s.daily, 64_100, "770,000 / 12 rounded down to a whole unit");
});

test("a payday day in settings wins over the salary schedule", () => {
  const s = buildUntilPayday(baseLedger(), TODAY, { ...defaultUntilPaydaySettings, paydayDay: 1 });
  assert.equal(s.payday, "2026-07-01");
  assert.equal(s.paydaySource, "setting");
  assert.equal(s.daysLeft, 16);
  assert.ok(s.bills.some((b) => b.name === "Rent"));
});

test("next payday on a day clamps to short months and skips today", () => {
  assert.equal(nextPaydayOnDay("2026-02-10", 31), "2026-02-28");
  assert.equal(nextPaydayOnDay("2026-02-28", 31), "2026-03-31");
  assert.equal(nextPaydayOnDay("2026-06-15", 15), "2026-07-15");
  assert.equal(nextPaydayOnDay("2026-12-20", 5), "2027-01-05");
});

test("with savings switched off, money moved into savings counts as going out", () => {
  const s = buildUntilPayday(baseLedger(), TODAY, { ...defaultUntilPaydaySettings, includeSavings: false });
  assert.equal(s.cash, 1_000_000);
  assert.equal(s.goalsHeld, 0, "goal money in an uncounted account is not subtracted");
  assert.equal(s.goalsPlanned, 30_000);
  assert.deepEqual(s.bills.map((b) => b.name).sort(), ["Rent", "To savings"]);
  assert.equal(s.free, 1_000_000 - 100_000 - 450_000 - 30_000);
});

test("without a salary schedule, payday is a guess at the 1st of next month", () => {
  const l = baseLedger({ recurring: [] , goals: [] });
  const s = buildUntilPayday(l, TODAY);
  assert.equal(s.payday, "2026-07-01");
  assert.equal(s.paydaySource, "guess");
  assert.equal(s.expectedPay, 0);
});

test("a cushion is kept aside and a shortfall gives no daily amount", () => {
  const s = buildUntilPayday(baseLedger(), TODAY, { ...defaultUntilPaydaySettings, cushion: 800_000 });
  assert.equal(s.free, -30_000);
  assert.equal(s.daily, 0);
});

function summary(over: Partial<UntilPaydaySummary> = {}): UntilPaydaySummary {
  return { ...buildUntilPayday(baseLedger(), TODAY), ...over };
}

test("verdicts: yes, tight, goals and not yet", () => {
  const s = summary({ usualDay: 40_000 });
  const yes = checkPurchase(s, 30_000);
  assert.equal(yes.verdict, "yes");
  assert.equal(yes.dailyAfter, 61_600);

  const tight = checkPurchase(s, 400_000);
  assert.equal(tight.verdict, "tight");
  assert.equal(tight.dailyAfter, 30_800);
  assert.equal(tight.belowUsualBy, 9_200);

  const goals = checkPurchase(s, 900_000);
  assert.equal(goals.verdict, "goals");
  assert.equal(goals.shortBy, 130_000);

  const notYet = checkPurchase(s, 1_200_000);
  assert.equal(notYet.verdict, "notYet");
  assert.equal(notYet.possibleOn, "2026-06-27");

  const never = checkPurchase(s, 5_000_000);
  assert.equal(never.possibleOn, null, "pay alone won't cover it");
});

test("without enough history any covered purchase is a plain yes", () => {
  const s = summary({ usualDay: null });
  assert.equal(checkPurchase(s, 700_000).verdict, "yes");
});

test("usual day leaves out recurring bills and one-offs", () => {
  const txs: Transaction[] = [];
  for (let d = 1; d <= 30; d++) {
    txs.push(tx({ id: `t${d}`, amount: 5_000, date: `2026-05-${String(d).padStart(2, "0")}` }));
  }
  txs.push(tx({ id: "rent-paid", amount: 400_000, date: "2026-05-20" }));
  txs.push(tx({ id: "big", amount: 900_000, date: "2026-06-01" }));
  txs.push(tx({ id: "today", amount: 99_000, date: TODAY }));
  const l = baseLedger({
    transactions: txs,
    recurring_occurrences: [{ id: "o", recurring_id: "rent", occurrence_date: "2026-05-20", transaction_id: "rent-paid" }],
  });
  // 31 everyday purchases (30 x 5,000 + one 900,000 one-off); the largest 5% (1) is dropped.
  // History starts 2026-05-01, 45 days before today.
  const usual = usualDailySpend(l, TODAY, new Set(["cur", "sav", "card"]), "AED");
  assert.equal(usual, Math.round(150_000 / 45));
});

test("usual day needs two weeks of history", () => {
  const l = baseLedger({ transactions: [tx({ id: "a", amount: 5_000, date: "2026-06-10" })] });
  assert.equal(usualDailySpend(l, TODAY, new Set(["cur"]), "AED"), null);
});

test("budget view shows what is left this month and the picked category's effect", () => {
  const l = baseLedger({
    categories: [
      { id: "food", name: "Dining", kind: "expense", color: "#000", parent_id: null },
      { id: "fun", name: "Fun", kind: "expense", color: "#000", parent_id: null },
    ] as Ledger["categories"],
    budgets: [{ id: "b1", category_id: "food", amount: 100_000, start_month: "2026-06", end_month: null }],
    transactions: [tx({ id: "d1", amount: 40_000, date: "2026-06-03", category_id: "food" })],
  });
  const s = buildUntilPayday(l, TODAY);
  assert.ok(s.budget);
  assert.equal(s.budget.left, 60_000);
  assert.equal(s.budget.daysLeft, 16);
  assert.equal(s.budget.daily, 3_700);

  const dining = checkPurchase(s, 80_000, "food");
  assert.equal(dining.budget?.category?.name, "Dining");
  assert.equal(dining.budget?.category?.remainingAfter, -20_000);
  assert.equal(dining.budget?.leftAfter, -20_000);

  const fun = checkPurchase(s, 80_000, "fun");
  assert.equal(fun.budget?.categoryUnbudgeted, true);
  assert.equal(fun.budget?.leftAfter, 60_000);
});

test("no budgets means no budget line", () => {
  assert.equal(buildUntilPayday(baseLedger(), TODAY).budget, null);
});

test("saved settings are read safely", () => {
  assert.deepEqual(parseUntilPaydaySettings(null), defaultUntilPaydaySettings);
  assert.deepEqual(parseUntilPaydaySettings({ paydayDay: 40, includeSavings: "x", cushion: -5 }), defaultUntilPaydaySettings);
  assert.deepEqual(parseUntilPaydaySettings({ paydayDay: 27, includeSavings: false, cushion: 50_000 }), {
    paydayDay: 27,
    includeSavings: false,
    cushion: 50_000,
  });
});

test("an unpaid bill from the last two weeks is still held back; older ones are not", () => {
  const l = baseLedger({
    recurring: [
      schedule({ id: "salary", name: "Salary", type: "income", amount: 1_500_000, start_date: "2026-01-27" }),
      schedule({ id: "late", name: "Late bill", amount: 90_000, start_date: "2026-01-10" }),
    ],
    recurring_occurrences: [1, 2, 3, 4, 5].map((m) => ({
      id: `o${m}`, recurring_id: "late", occurrence_date: `2026-0${m}-10`, transaction_id: `t${m}`,
    })),
    goals: [],
  });
  const s = buildUntilPayday(l, TODAY);
  const late = s.bills.filter((b) => b.name === "Late bill");
  assert.equal(late.length, 1, "June 10 is 5 days overdue and unpaid");
  assert.equal(late[0].overdue, true);
  assert.equal(late[0].date, TODAY);

  const stale = buildUntilPayday({ ...l, recurring_occurrences: [] }, TODAY);
  assert.equal(stale.bills.filter((b) => b.name === "Late bill").length, 1, "only the recent one, not every month since January");
});

test("a payment already recorded for a later date before payday is held back", () => {
  const l = baseLedger({
    recurring: [schedule({ id: "salary", name: "Salary", type: "income", amount: 1_500_000, start_date: "2026-01-27" })],
    goals: [],
    transactions: [
      tx({ id: "ahead", amount: 90_000, date: "2026-06-20" }),
      tx({ id: "move", type: "transfer", amount: 50_000, date: "2026-06-21", to_account_id: "sav" }),
      tx({ id: "after", amount: 70_000, date: "2026-06-28" }),
    ],
  });
  const s = buildUntilPayday(l, TODAY);
  assert.equal(s.recordedAhead, 90_000, "transfers between counted accounts and items after payday don't count");
  assert.equal(s.free, 1_500_000 - 100_000 - 90_000);
});
