import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  compactStack,
  crashGroupKey,
  isNoiseError,
  sanitizeCrashReport,
  scrubMessage,
} from "../src/crashReport.ts";
import { buildCrashReport } from "../src/crashReporter.ts";
import { crashAlert, reportsFromBody } from "../supabase/functions/crash-report/alert.ts";

test("messages lose anything that could be personal", () => {
  const cases: [string, string][] = [
    ["Cannot read properties of undefined (reading 'amount')", "Cannot read properties of undefined (reading 'amount')"],
    ['Unexpected token \'A\', "AED 123.45 at CARREFOUR" is not valid JSON', "Unexpected token 'A', \"<text>\" is not valid JSON"],
    ["No account for jane.doe@example.com", "No account for <email>"],
    ["Balance 4,210.50 doesn't match 4210", "Balance # doesn't match #"],
    ["Row 3f2b8c1e-1234-4abc-9def-0123456789ab missing", "Row <id> missing"],
    ["Fetch https://x.supabase.co/rest/v1/qadr_transactions?id=eq.5 failed", "Fetch <url> failed"],
    ["Bad payee 'Boon Specialty Coffee'", "Bad payee '<text>'"],
    ["Card XX4512 declined", "Card XX# declined"],
    ["Bad payee 'Carrefour'", "Bad payee '<text>'"],
    ["'talabat' is not defined", "'talabat' is not defined"],
    ["Cannot read properties of null (reading 'balance_minor')", "Cannot read properties of null (reading 'balance_minor')"],
    ["Unexpected token 'A'", "Unexpected token 'A'"],
    [`token ${"a1B2".repeat(15)} rejected`, "token <long> rejected"],
  ];
  for (const [raw, want] of cases) assert.equal(scrubMessage(raw), want, raw);
  assert.ok(scrubMessage("x".repeat(1000)).length <= 300);
});

test("stacks keep only code locations, without hosts, queries or build hashes", () => {
  const chrome = [
    "TypeError: Cannot read properties of undefined (reading 'amount') for AED 50",
    "    at totalFor (https://sifr.example.com/assets/main-Bx3k_9aQ.js:12:345)",
    "    at async load (https://sifr.example.com/assets/ReportsPage-D1x2y3z4.js?v=2:1:99)",
    "    at https://sifr.example.com/assets/vendor-react-abcdef12.js:5:6",
    "    at chrome-extension://abcdef/content.js:1:1",
    "    at x (https://sifr.example.com/assets/index-Cb-dE_1x.js:2:3)",
  ].join("\n");
  assert.equal(
    compactStack(chrome),
    "totalFor @ main.js:12:345\nload @ ReportsPage.js:1:99\nvendor-react.js:5:6\n<extension>\nx @ index.js:2:3",
  );
  const firefox = "totalFor@https://sifr.example.com/assets/main-Bx3k_9aQ.js:12:345\n@https://x/assets/a.js:1:2";
  assert.equal(compactStack(firefox), "totalFor @ main.js:12:345\na.js:1:2");
  const java = [
    "java.lang.IllegalStateException: boom for card 4512",
    "\tat com.silsilalabs.qadr.sms.SmsProcessWorker.doWork(SmsProcessWorker.kt:88)",
    "\tat android.os.Handler.dispatchMessage(Native Method)",
    "Caused by: java.io.IOException: secret text",
    "\tat okhttp3.Call.execute(Unknown Source)",
  ].join("\n");
  assert.equal(
    compactStack(java),
    [
      "at com.silsilalabs.qadr.sms.SmsProcessWorker.doWork(SmsProcessWorker.kt:88)",
      "at android.os.Handler.dispatchMessage(Native Method)",
      "Caused by: java.io.IOException",
      "at okhttp3.Call.execute(Unknown Source)",
    ].join("\n"),
  );
});

test("reports are checked and cleaning twice changes nothing", () => {
  assert.equal(sanitizeCrashReport(null), null);
  assert.equal(sanitizeCrashReport({ platform: "ios", kind: "error" }), null);
  assert.equal(sanitizeCrashReport({ platform: "web", kind: "nope" }), null);
  const once = sanitizeCrashReport({
    platform: "web",
    kind: "render",
    name: "Type Error<script>",
    message: "Payee 'Boon Coffee' cost 12.50 for a@b.co",
    stack: "at f (https://h/assets/x-abcdef12.js:1:2)",
    where: "Overview<img>",
    version: "1.5.0 (beta)",
    extra: "dropped",
  });
  assert.deepEqual(once, {
    platform: "web",
    kind: "render",
    name: "TypeErrorscript",
    message: "Payee '<text>' cost # for <email>",
    stack: "f @ x.js:1:2",
    where: "Overviewimg",
    version: "1.5.0beta",
  });
  assert.deepEqual(sanitizeCrashReport(once), once);
});

test("the same crash in a new build groups with the old one", () => {
  const a = sanitizeCrashReport({ platform: "web", kind: "error", name: "TypeError", message: "x is 5", stack: "at f (https://h/assets/main-aaaaaaaa.js:1:20)", version: "a" })!;
  const b = sanitizeCrashReport({ platform: "web", kind: "error", name: "TypeError", message: "x is 7", stack: "at f (https://h/assets/main-bbbbbbbb.js:3:99)", version: "b" })!;
  const c = sanitizeCrashReport({ platform: "web", kind: "error", name: "TypeError", message: "x is 7", stack: "at g (https://h/assets/main-bbbbbbbb.js:3:99)", version: "b" })!;
  assert.equal(crashGroupKey(a), crashGroupKey(b));
  assert.notEqual(crashGroupKey(a), crashGroupKey(c));
});

test("noise and thrown strings don't become reports with their text", () => {
  assert.equal(isNoiseError("Error", "Script error.", ""), true);
  assert.equal(isNoiseError("Error", "ResizeObserver loop completed with undelivered notifications.", ""), true);
  assert.equal(isNoiseError("TypeError", "Failed to fetch dynamically imported module: /assets/a.js", ""), true);
  assert.equal(isNoiseError("TypeError", "boom", "at chrome-extension://x/y.js:1:1"), true);
  assert.equal(isNoiseError("TypeError", "boom", "at f (https://h/assets/a.js:1:1)"), false);
  const context = { platform: "web" as const, version: "v1", where: "Overview" };
  assert.equal(buildCrashReport("AED 500 to Jane", "promise", context)?.message, "Non-error value thrown (string)");
  assert.equal(buildCrashReport(new Error("Script error."), "error", context), null);
  assert.equal(buildCrashReport(new TypeError("bad"), "error", context)?.where, "Overview");
});

test("the owner's alert holds only the cleaned report", () => {
  const report = sanitizeCrashReport({ platform: "android", kind: "native", name: "java.lang.NullPointerException", message: "card 4512", stack: "", where: "Settings", version: "1.5.0" })!;
  const alert = crashAlert(report, "Sifr");
  assert.equal(alert.subject, "Sifr: new crash on Android");
  assert.match(alert.text, /java\.lang\.NullPointerException: card #/);
  assert.doesNotMatch(alert.text, /4512/);
  assert.equal(alert.push.url, "/?settings=crashes");
  assert.equal(reportsFromBody({ reports: [1, 2, 3, 4, 5, 6, 7] }, 5).length, 5);
  assert.deepEqual(reportsFromBody({ platform: "web" }, 5), [{ platform: "web" }]);
  assert.deepEqual(reportsFromBody("x", 5), []);
});

test("crash-report runs without sign-in and stores nothing that points at a person", () => {
  const config = readFileSync("supabase/config.toml", "utf8");
  assert.match(config, /\[functions\.crash-report\]\s*verify_jwt = false/);
  const sql = readFileSync("supabase/migrations/20270101000500_crash_reports.sql", "utf8");
  const table = /create table if not exists public\.qadr_crash_reports \(([\s\S]*?)\n\);/.exec(sql)?.[1] ?? "";
  assert.ok(table, "table found");
  assert.doesNotMatch(table, /user_id|email|ip_address|user_agent/);
  assert.match(sql, /grant execute on function public\.qadr_record_crash\([^)]*\) to service_role;/);
  assert.doesNotMatch(sql, /qadr_record_crash\([^)]*\) to (?:anon|authenticated)/);
  const reporter = readFileSync("src/crashReporter.ts", "utf8");
  assert.doesNotMatch(reporter, /Authorization/, "reports go without a sign-in token");
});
