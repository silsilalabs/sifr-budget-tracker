import test from "node:test";
import assert from "node:assert/strict";
import { matchCategoryByName, normaliseDigits, parseQuickEntry } from "../src/quickEntry.ts";

const today = "2026-12-30";
const accounts = [
  { id: "cash", name: "Cash" },
  { id: "card", name: "Everyday Card" },
  { id: "naqd", name: "النقد" },
  { id: "visa", name: "Visa 1234" },
];
const parse = (text: string) => parseQuickEntry(text, { today, accounts });

test("payee and amount in either order", () => {
  assert.deepEqual(parse("coffee 15"), { tags: [], payee: "coffee", amount: "15" });
  assert.equal(parse("15 coffee").payee, "coffee");
  assert.equal(parse("15 coffee").amount, "15");
  assert.equal(parse("Coffee 12.50").amount, "12.50");
  assert.equal(parse("15").payee, "");
  assert.equal(parse("15").amount, "15");
  assert.equal(parse("coffee").amount, undefined);
  assert.equal(parse("").payee, "");
});

test("thousands, decimal commas and k", () => {
  assert.equal(parse("rent 4,500").amount, "4500");
  assert.equal(parse("rent 12,5").amount, "12.5");
  assert.equal(parse("laptop 3.2k").amount, "3200");
  assert.equal(parse("laptop 2k").amount, "2000");
});

test("names with digits stay in the payee", () => {
  const r = parse("7eleven 20");
  assert.equal(r.payee, "7eleven");
  assert.equal(r.amount, "20");
  const two = parse("2 coffees 30");
  assert.equal(two.amount, "30");
  assert.equal(two.payee, "2 coffees");
});

test("currency next to or stuck to the amount", () => {
  assert.deepEqual(
    [parse("dinner 40 usd").currency, parse("dinner 40 usd").payee],
    ["USD", "dinner"],
  );
  assert.equal(parse("dinner USD 40").currency, "USD");
  assert.equal(parse("dinner $40").currency, "USD");
  assert.equal(parse("dinner $40").amount, "40");
  assert.equal(parse("taxi 25aed").currency, "AED");
  assert.equal(parse("taxi 25 dhs").currency, "AED");
  assert.equal(parse("hotel €120").currency, "EUR");
  // The number with a currency wins over a plain one.
  const r = parse("2 nights hotel 300 eur");
  assert.equal(r.amount, "300");
  assert.equal(r.payee, "2 nights hotel");
  // Words that look like codes but aren't currencies stay put.
  assert.equal(parse("the 15").payee, "the");
});

test("dates", () => {
  assert.equal(parse("lunch 42 yesterday").date, "2026-12-29");
  assert.equal(parse("lunch 42 yesterday").payee, "lunch");
  assert.equal(parse("lunch 42 today").date, today);
  assert.equal(parse("lunch 42 3 days ago").date, "2026-12-27");
  assert.equal(parse("lunch 42 3 days ago").amount, "42");
  assert.equal(parse("lunch 42 28/12").date, "2026-12-28");
  // A day/month later than today without a year is last year's.
  assert.equal(parse("gift 100 31/12").date, "2025-12-31");
  assert.equal(parse("gift 100 2026-11-05").date, "2026-11-05");
  assert.equal(parse("gift 100 31/02").date, undefined);
  assert.equal(parse("gift 100 28.12.2026").date, "2026-12-28");
  // A decimal amount is never a date.
  assert.deepEqual(
    [parse("coffee 12.05").amount, parse("coffee 12.05").date],
    ["12.05", undefined],
  );
  const dec = parse("coffee 12.5 yesterday");
  assert.deepEqual([dec.amount, dec.date, dec.payee], ["12.5", "2026-12-29", "coffee"]);
  assert.equal(parse("coffee 15").date, undefined);
});

test("income and expense", () => {
  assert.equal(parse("+500 freelance").type, "income");
  assert.equal(parse("+500 freelance").payee, "freelance");
  assert.equal(parse("salary 12000").type, "income");
  assert.equal(parse("-15 coffee").type, "expense");
  assert.equal(parse("coffee 15").type, undefined);
});

test("accounts after a preposition", () => {
  const r = parse("groceries 120 from everyday card");
  assert.equal(r.accountId, "card");
  assert.equal(r.payee, "groceries");
  assert.equal(parse("taxi 30 with cash").accountId, "cash");
  // Digits in an account name are not the amount.
  const visa = parse("coffee 15 from Visa 1234");
  assert.deepEqual([visa.amount, visa.accountId, visa.payee], ["15", "visa", "coffee"]);
  // "on" only takes an account when one follows.
  const on = parse("spent 15 on coffee");
  assert.equal(on.accountId, undefined);
  assert.equal(on.payee, "coffee");
  assert.equal(on.amount, "15");
  // A payee word that is an account name, without a preposition, stays a payee.
  assert.equal(parse("cash 50").payee, "cash");
});

test("tags", () => {
  const r = parse("lunch 42 #work #team");
  assert.deepEqual(r.tags, ["work", "team"]);
  assert.equal(r.payee, "lunch");
});

test("Arabic text and digits", () => {
  assert.equal(normaliseDigits("١٥٫٥٠"), "15.50");
  assert.equal(normaliseDigits("۱۲"), "12");
  const r = parse("قهوة ١٥");
  assert.equal(r.payee, "قهوة");
  assert.equal(r.amount, "15");
  assert.equal(parse("قهوة 15").amount, "15");
  assert.equal(parse("غداء ٤٢ أمس").date, "2026-12-29");
  assert.equal(parse("غداء ٤٢ أمس").payee, "غداء");
  assert.equal(parse("غداء ٤٢ قبل أمس").date, "2026-12-28");
  assert.equal(parse("غداء ٤٢ قبل أمس").payee, "غداء");
  assert.equal(parse("عشاء ٤٠ دولار").currency, "USD");
  assert.equal(parse("تاكسي ٢٥ درهم").currency, "AED");
  assert.equal(parse("راتب ١٢٠٠٠").type, "income");
  const filler = parse("دفعت ١٥ على قهوة");
  assert.equal(filler.payee, "قهوة");
  assert.equal(filler.amount, "15");
  const acc = parse("بقالة ٨٠ من النقد");
  assert.equal(acc.accountId, "naqd");
  assert.equal(acc.payee, "بقالة");
  const joined = parse("بقالة ٨٠ بالنقد");
  assert.equal(joined.accountId, "naqd");
  assert.equal(joined.payee, "بقالة");
});

test("category from a name in the text", () => {
  const cats = [
    { id: "groceries", name: "Groceries" },
    { id: "eat", name: "Eating out" },
    { id: "taxi", name: "تاكسي" },
    { id: "car", name: "السيارة" },
    { id: "x", name: "Tv" },
  ];
  assert.equal(matchCategoryByName("groceries", cats)?.id, "groceries");
  assert.equal(matchCategoryByName("carrefour grocery", cats)?.id, "groceries");
  assert.equal(matchCategoryByName("eating out with friends", cats)?.id, "eat");
  assert.equal(matchCategoryByName("تاكسي", cats)?.id, "taxi");
  assert.equal(matchCategoryByName("سيارة", cats)?.id, "car");
  assert.equal(matchCategoryByName("coffee", cats), undefined);
  assert.equal(matchCategoryByName("tv", cats), undefined);
});
