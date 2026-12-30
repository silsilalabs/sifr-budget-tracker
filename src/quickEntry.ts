/* Reads a short typed entry such as "coffee 15", "lunch 42 yesterday", "+5000 salary" or "قهوة ١٥" into the
   pieces Quick add needs: amount, payee, and, when the text says so, currency, date, account, income and tags.

   It runs on the device as you type. Nothing is sent anywhere. The category comes afterwards from your own
   past transactions (see ledger/history.ts) or from a category name in the text (matchCategoryByName). */
import { SUPPORTED_CURRENCIES } from "./currency.ts";

export interface QuickEntry {
  /** Plain digits with "." for decimals ("15", "1500", "12.50"), or undefined when no amount was typed. */
  amount?: string;
  currency?: string;
  /** Only set when the text says so: a leading "+" or an income word means income, "-" means expense. */
  type?: "expense" | "income";
  /** ISO date, only when the text names one ("yesterday", "2026-12-28", "28/12"). */
  date?: string;
  accountId?: string;
  tags: string[];
  /** What is left once the amount, date, account and tags are taken out. */
  payee: string;
}

export interface QuickEntryOptions {
  today: string;
  accounts?: ReadonlyArray<{ id: string; name: string }>;
}

const DIGITS: Record<string, string> = {};
for (let i = 0; i < 10; i++) {
  DIGITS[String.fromCharCode(0x0660 + i)] = String(i); // Arabic-Indic ٠-٩
  DIGITS[String.fromCharCode(0x06f0 + i)] = String(i); // Extended (Persian/Urdu) ۰-۹
}

/** Arabic and Persian digits to ASCII, Arabic decimal and thousands separators to "." and ",". */
export function normaliseDigits(text: string): string {
  return text
    .replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => DIGITS[d] ?? d)
    .replace(/\u066b/g, ".")
    .replace(/\u066c/g, ",");
}

const ISO_CODES = new Set(SUPPORTED_CURRENCIES.map((c) => c.code.toUpperCase()));

/** Words and symbols people type for a currency, beyond the ISO code itself. */
const CURRENCY_WORDS: Record<string, string> = {
  DH: "AED",
  DHS: "AED",
  "DHS.": "AED",
  DIRHAM: "AED",
  DIRHAMS: "AED",
  "د.إ": "AED",
  "د.إ.": "AED",
  درهم: "AED",
  دراهم: "AED",
  "$": "USD",
  دولار: "USD",
  "€": "EUR",
  يورو: "EUR",
  "£": "GBP",
  "₹": "INR",
  RS: "INR",
  روبية: "INR",
  ريال: "SAR",
};

function currencyOf(word: string): string | undefined {
  const upper = word.toUpperCase();
  if (CURRENCY_WORDS[upper]) return CURRENCY_WORDS[upper];
  if (CURRENCY_WORDS[word]) return CURRENCY_WORDS[word];
  if (/^[A-Z]{3}$/.test(upper) && ISO_CODES.has(upper)) return upper;
  return undefined;
}

const NUMBER = "(\\d[\\d,]*(?:\\.\\d+)?|\\.\\d+)(k)?";
const NUMBER_ONLY = new RegExp(`^${NUMBER}$`, "i");
// "15aed", "aed15", "$15", "15$", "15د.إ"
const NUMBER_WITH_CURRENCY = new RegExp(
  `^(?:([^\\d\\s.,]{1,8}?)\\.?)?${NUMBER}(?:([^\\d\\s,]{1,8}))?$`,
  "i",
);

function cleanNumber(raw: string, thousands?: string): string | undefined {
  // "1,200" is twelve hundred; a lone comma before 1-2 digits ("12,5") is a decimal comma.
  let text = raw;
  if (/^\d+,\d{1,2}$/.test(text)) text = text.replace(",", ".");
  else text = text.replace(/,/g, "");
  let value = Number(text);
  if (!Number.isFinite(value) || value <= 0) return undefined;
  if (thousands) value *= 1000;
  if (value > 1e12) return undefined;
  const fixed = thousands ? String(Math.round(value * 1000) / 1000) : text.replace(/^\./, "0.");
  return fixed;
}

const TODAY_WORDS = new Set(["today", "اليوم"]);
const YESTERDAY_WORDS = new Set(["yesterday", "yday", "أمس", "امس", "الأمس", "البارحة", "مبارح"]);

function shiftDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function validIso(y: number, m: number, d: number): string | undefined {
  if (m < 1 || m > 12 || d < 1 || d > 31) return undefined;
  const iso = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const back = new Date(`${iso}T12:00:00Z`);
  return back.getUTCDate() === d ? iso : undefined;
}

/** A date token: ISO, day/month (UAE order) with an optional year, or day.month.year. "12.05" alone is an
    amount, never a date. A date without a year that would fall after today means last year's. */
function dateOf(token: string, today: string): string | undefined {
  const iso = token.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) return validIso(+iso[1], +iso[2], +iso[3]);
  const dm =
    token.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/) ??
    token.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/);
  if (!dm) return undefined;
  const thisYear = Number(today.slice(0, 4));
  if (dm[3]) {
    const y = dm[3].length === 2 ? 2000 + Number(dm[3]) : Number(dm[3]);
    return validIso(y, +dm[2], +dm[1]);
  }
  const candidate = validIso(thisYear, +dm[2], +dm[1]);
  if (candidate && candidate > today) return validIso(thisYear - 1, +dm[2], +dm[1]);
  return candidate;
}

const INCOME_WORDS = new Set([
  "salary",
  "income",
  "refund",
  "refunded",
  "received",
  "cashback",
  "bonus",
  "paycheck",
  "payday",
  "راتب",
  "الراتب",
  "دخل",
  "استرداد",
  "مرتجع",
  "مكافأة",
  "مكافاة",
]);

/** Little words that only join the pieces ("spent 15 on coffee", "دفعت ١٥ على قهوة"). */
const LEADING_FILLER = new Set([
  "spent",
  "paid",
  "pay",
  "bought",
  "add",
  "for",
  "on",
  "at",
  "دفعت",
  "صرفت",
  "اشتريت",
  "على",
  "في",
  "لـ",
]);
const TRAILING_FILLER = new Set(["for", "on", "at", "in", "to", "على", "في", "لـ", "من"]);
const ACCOUNT_PREPOSITIONS = new Set(["from", "with", "via", "using", "by", "on", "من", "عبر", "بواسطة", "بـ", "ب"]);

function fold(text: string): string {
  return text.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").trim();
}

/** Pull "from Cash" / "with ADCB card" / "من النقد" out of the token list, longest account name first. */
function takeAccount(
  tokens: string[],
  accounts: ReadonlyArray<{ id: string; name: string }>,
): string | undefined {
  const named = accounts
    .map((a) => ({ id: a.id, words: fold(a.name).split(" ").filter(Boolean) }))
    .filter((a) => a.words.length > 0)
    .sort((a, b) => b.words.length - a.words.length);
  const folded = tokens.map(fold);
  for (let i = 0; i < tokens.length; i++) {
    let start = i;
    let attached = "";
    if (ACCOUNT_PREPOSITIONS.has(folded[i])) start = i + 1;
    else if (/^بـ?./.test(folded[i]) && i > 0) {
      // Arabic joins "ب" to the next word: "بالنقد" / "بـADCB".
      attached = folded[i].replace(/^بـ?/, "").replace(/^ال/, "");
    } else continue;
    for (const acc of named) {
      if (attached) {
        const first = acc.words[0].replace(/^ال/, "");
        if (acc.words.length === 1 && first === attached) {
          tokens.splice(i, 1);
          return acc.id;
        }
        continue;
      }
      const slice = folded.slice(start, start + acc.words.length);
      if (slice.length === acc.words.length && slice.every((w, k) => w === acc.words[k])) {
        // Leave "on" alone when it isn't followed by an account: "spent on coffee".
        tokens.splice(i, start - i + acc.words.length);
        return acc.id;
      }
    }
  }
  return undefined;
}

export function parseQuickEntry(input: string, options: QuickEntryOptions): QuickEntry {
  const result: QuickEntry = { tags: [], payee: "" };
  let text = normaliseDigits(input.normalize("NFKC")).trim();
  if (!text) return result;

  const sign = text.match(/^([+\-−])\s*/);
  if (sign) {
    result.type = sign[1] === "+" ? "income" : "expense";
    text = text.slice(sign[0].length);
  }

  let tokens = text.split(/\s+/).filter(Boolean);

  // Tags: "#work".
  tokens = tokens.filter((t) => {
    const tag = t.match(/^#([\p{L}\p{N}_-]{1,40})$/u);
    if (tag) {
      if (!result.tags.includes(tag[1])) result.tags.push(tag[1]);
      return false;
    }
    return true;
  });

  // Dates.
  for (let i = 0; i < tokens.length; i++) {
    const word = fold(tokens[i]).replace(/[.,!]+$/, "");
    const next = fold(tokens[i + 1] ?? "");
    let date: string | undefined;
    let used = 1;
    if (TODAY_WORDS.has(word)) date = options.today;
    else if (YESTERDAY_WORDS.has(word)) {
      date = shiftDays(options.today, -1);
      // "قبل أمس" / "أول أمس" is the day before.
      const prev = fold(tokens[i - 1] ?? "");
      if (prev === "قبل" || prev === "أول" || prev === "اول") {
        date = shiftDays(options.today, -2);
        i -= 1;
        used = 2;
      }
    } else if (/^\d+$/.test(word) && /^days?$/.test(next) && fold(tokens[i + 2] ?? "") === "ago") {
      const n = Number(word);
      if (n >= 1 && n <= 60) {
        date = shiftDays(options.today, -n);
        used = 3;
      }
    } else date = dateOf(word, options.today);
    if (date) {
      result.date = date;
      tokens.splice(i, used);
      break;
    }
  }

  // Accounts first, so a number in an account name ("Visa 1234") is never read as the amount.
  if (options.accounts?.length) {
    const accountId = takeAccount(tokens, options.accounts);
    if (accountId) result.accountId = accountId;
  }

  // Amount and currency: a number with a currency next to it or stuck to it wins, otherwise the last
  // plain number ("2 coffees 30" is 30).
  type Hit = { index: number; length: number; amount: string; currency?: string };
  const hits: Hit[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const plain = t.match(NUMBER_ONLY);
    if (plain) {
      const amount = cleanNumber(plain[1], plain[2]);
      if (!amount) continue;
      const before = i > 0 ? currencyOf(tokens[i - 1]) : undefined;
      const after = i + 1 < tokens.length ? currencyOf(tokens[i + 1]) : undefined;
      if (after) hits.push({ index: i, length: 2, amount, currency: after });
      else if (before) hits.push({ index: i - 1, length: 2, amount, currency: before });
      else hits.push({ index: i, length: 1, amount });
      continue;
    }
    const stuck = t.match(NUMBER_WITH_CURRENCY);
    if (stuck && (stuck[1] || stuck[4])) {
      const currency = currencyOf(stuck[1] ?? "") ?? currencyOf(stuck[4] ?? "");
      const amount = cleanNumber(stuck[2], stuck[3]);
      if (currency && amount) hits.push({ index: i, length: 1, amount, currency });
    }
  }
  const pick = hits.filter((h) => h.currency).pop() ?? hits.pop();
  if (pick) {
    result.amount = pick.amount;
    if (pick.currency) result.currency = pick.currency;
    tokens.splice(pick.index, pick.length);
  }

  if (!result.type && tokens.some((t) => INCOME_WORDS.has(fold(t)))) result.type = "income";

  while (tokens.length && LEADING_FILLER.has(fold(tokens[0]))) tokens.shift();
  while (tokens.length && TRAILING_FILLER.has(fold(tokens[tokens.length - 1]))) tokens.pop();

  result.payee = tokens
    .join(" ")
    .replace(/^[\s,.;:–—-]+|[\s,;:–—-]+$/g, "")
    .slice(0, 120);
  return result;
}

/**
 * The category whose name is in the text ("groceries 120", "تاكسي ٣٠"), for when your history has nothing on
 * this payee yet. The longest name wins, so "Eating out" beats "Eating".
 */
export function matchCategoryByName<T extends { id: string; name: string }>(
  text: string,
  categories: readonly T[],
): T | undefined {
  const words = ` ${fold(text).replace(/[^\p{L}\p{N}& ]+/gu, " ").replace(/\s+/g, " ")} `;
  if (!words.trim()) return undefined;
  let best: T | undefined;
  let bestLength = 0;
  for (const c of categories) {
    const name = fold(c.name).replace(/[^\p{L}\p{N}& ]+/gu, " ").replace(/\s+/g, " ").trim();
    if (name.length < 3) continue;
    const variants = [name, name.endsWith("s") ? name.slice(0, -1) : `${name}s`];
    if (name.endsWith("ies")) variants.push(`${name.slice(0, -3)}y`);
    else if (name.endsWith("y")) variants.push(`${name.slice(0, -1)}ies`);
    if (/^ال/.test(name)) variants.push(name.slice(2));
    else variants.push(`ال${name}`);
    if (variants.some((v) => v.length >= 3 && words.includes(` ${v} `)) && name.length > bestLength) {
      best = c;
      bestLength = name.length;
    }
  }
  return best;
}
