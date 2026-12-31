import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  jwtAal,
  MFA_REQUIRED_CODE as FUNCTION_CODE,
  needsAuthenticatorStep,
} from "../supabase/functions/_shared/twoFactor.ts";
import { MFA_REQUIRED_CODE } from "../src/supabaseBackend.ts";

const jwt = (claims: Record<string, unknown>) =>
  `x.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sig`;
const verified = { factors: [{ status: "verified" }] };

test("the app, the database and the Edge Functions use the same error code", () => {
  assert.equal(FUNCTION_CODE, MFA_REQUIRED_CODE);
  const sql = readFileSync(
    new URL("../supabase/migrations/20270101000600_require_two_factor.sql", import.meta.url),
    "utf8",
  );
  assert.match(sql, new RegExp(`'code', '${MFA_REQUIRED_CODE}'`));
  assert.match(sql, /'status', 401/);
});

test("jwtAal reads the claim and copes with junk", () => {
  assert.equal(jwtAal(jwt({ aal: "aal2" })), "aal2");
  assert.equal(jwtAal(jwt({ sub: "x" })), "");
  assert.equal(jwtAal("not-a-jwt"), "");
  assert.equal(jwtAal(""), "");
});

test("Edge Functions want the code only from people who turned two-factor on", () => {
  assert.equal(needsAuthenticatorStep(jwt({ aal: "aal1" }), verified), true);
  assert.equal(needsAuthenticatorStep(jwt({ aal: "aal2" }), verified), false);
  assert.equal(needsAuthenticatorStep(jwt({ aal: "aal1" }), { factors: [] }), false);
  assert.equal(needsAuthenticatorStep(jwt({ aal: "aal1" }), { factors: [{ status: "unverified" }] }), false);
  assert.equal(needsAuthenticatorStep(jwt({ aal: "aal1" }), {}), false);
  assert.equal(needsAuthenticatorStep("garbage", verified), true);
});

test("functions that act for a person check the authenticator step; mfa-recovery doesn't", () => {
  const src = (name: string) =>
    readFileSync(new URL(`../supabase/functions/${name}/index.ts`, import.meta.url), "utf8");
  for (const name of ["zewar-link", "notify-test", "push-test"]) {
    assert.match(src(name), /needsAuthenticatorStep\(/, name);
  }
  assert.doesNotMatch(src("mfa-recovery"), /needsAuthenticatorStep\(/);
});
