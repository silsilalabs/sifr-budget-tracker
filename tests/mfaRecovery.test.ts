import assert from "node:assert/strict";
import test from "node:test";
import { cleanRecoveryCode, redeemRecoveryCode, type RecoveryDeps } from "../supabase/functions/mfa-recovery/logic.ts";
import { formatRecoveryCodeInput, recoveryCodesFile } from "../src/mfaRecoveryNotice.ts";

function deps(status: string, factors = ["f1", "f2"]) {
  const calls: string[] = [];
  const d: RecoveryDeps = {
    async redeem(code) {
      calls.push(`redeem:${code}`);
      return status;
    },
    async listFactorIds() {
      calls.push("list");
      return factors;
    },
    async deleteFactor(id) {
      calls.push(`delete:${id}`);
    },
    async reset() {
      calls.push("reset");
    },
  };
  return { d, calls };
}

test("recovery codes are read however people type them", () => {
  assert.equal(cleanRecoveryCode("abcde-23456"), "ABCDE23456");
  assert.equal(cleanRecoveryCode(" ABCDE 23456 "), "ABCDE23456");
  for (const bad of ["", "ABCDE", "ABCDE-234567", 42, null, "x".repeat(100)]) {
    assert.equal(cleanRecoveryCode(bad), null, String(bad));
  }
});

test("a good code removes every authenticator, then the old codes", async () => {
  const { d, calls } = deps("ok");
  const r = await redeemRecoveryCode({ code: "abcde-23456" }, d);
  assert.equal(r.status, 200);
  assert.deepEqual(calls, ["redeem:ABCDE23456", "list", "delete:f1", "delete:f2", "reset"]);
});

test("a wrong, missing or locked code changes nothing", async () => {
  for (const [status, http, code] of [
    ["invalid", 400, "invalid"],
    ["none", 400, "none"],
    ["locked", 429, "locked"],
    ["something else", 400, "invalid"],
  ] as const) {
    const { d, calls } = deps(status);
    const r = await redeemRecoveryCode({ code: "ABCDE-23456" }, d);
    assert.equal(r.status, http, status);
    assert.equal("code" in r.body && r.body.code, code);
    assert.deepEqual(calls, ["redeem:ABCDE23456"], status);
  }
});

test("a malformed code isn't even sent to the database", async () => {
  const { d, calls } = deps("ok");
  const r = await redeemRecoveryCode({ code: "123456" }, d);
  assert.equal(r.status, 400);
  assert.deepEqual(calls, []);
});

test("a failed factor removal keeps the remaining codes", async () => {
  const { d, calls } = deps("ok");
  d.deleteFactor = async () => {
    throw new Error("admin api down");
  };
  await assert.rejects(redeemRecoveryCode({ code: "ABCDE-23456" }, d));
  assert.ok(!calls.includes("reset"));
});

test("the sign-in field shows the code as XXXXX-XXXXX", () => {
  assert.equal(formatRecoveryCodeInput("abc"), "ABC");
  assert.equal(formatRecoveryCodeInput("abcde2"), "ABCDE-2");
  assert.equal(formatRecoveryCodeInput("ab cd-e23456789"), "ABCDE-23456");
});

test("the downloaded file lists every code", () => {
  const text = recoveryCodesFile("App", "a@example.test", ["AAAAA-22222", "BBBBB-33333"], new Date("2027-01-02T10:00:00Z"));
  assert.match(text, /a@example\.test/);
  assert.match(text, /2027-01-02/);
  assert.match(text, /AAAAA-22222\nBBBBB-33333/);
});
