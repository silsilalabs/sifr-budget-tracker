import assert from "node:assert/strict";
import test from "node:test";
import {
  isPasswordLeaked,
  LEAKED_PASSWORD_MESSAGE,
  PWNED_RANGE_URL,
  rangeHasSuffix,
  sha1Hex,
} from "../src/leakedPassword.ts";
import { BackendError } from "../src/backendTypes.ts";
import { SupabaseBackend } from "../src/supabaseBackend.ts";

// SHA-1 of "password" (a well-known public test vector, not anyone's real password).
const PASSWORD_SHA1 = "5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8";

test("sha1Hex gives the uppercase SHA-1 digest", async () => {
  assert.equal(await sha1Hex("password"), PASSWORD_SHA1);
});

test("rangeHasSuffix matches the suffix and ignores padding rows", () => {
  const suffix = PASSWORD_SHA1.slice(5);
  assert.equal(
    rangeHasSuffix(
      `0018A45C4D1DEF81644B54AB7F969B88D65:1\r\n${suffix}:9545824\r\n`,
      suffix,
    ),
    true,
  );
  assert.equal(rangeHasSuffix(`${suffix.toLowerCase()}:3`, suffix), true);
  assert.equal(
    rangeHasSuffix(`${suffix}:0`, suffix),
    false,
    "padding rows have count 0",
  );
  assert.equal(
    rangeHasSuffix("0018A45C4D1DEF81644B54AB7F969B88D65:1", suffix),
    false,
  );
});

test("isPasswordLeaked sends only the 5-character prefix, with padding", async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetcher = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return new Response(`${PASSWORD_SHA1.slice(5)}:42\r\nABCDEF:0`, {
      status: 200,
    });
  }) as unknown as typeof fetch;
  assert.equal(await isPasswordLeaked("password", fetcher), true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${PWNED_RANGE_URL}5BAA6`);
  assert.ok(
    !calls[0].url.includes(PASSWORD_SHA1.slice(5)),
    "the rest of the hash stays on the device",
  );
  assert.equal(new Headers(calls[0].init?.headers).get("Add-Padding"), "true");
  assert.equal(calls[0].init?.body, undefined);
});

test("isPasswordLeaked returns false for a password not in the range", async () => {
  const fetcher = (async () =>
    new Response("0018A45C4D1DEF81644B54AB7F969B88D65:1", {
      status: 200,
    })) as unknown as typeof fetch;
  assert.equal(await isPasswordLeaked("password", fetcher), false);
});

test("isPasswordLeaked retries without the padding header, then fails open", async () => {
  let n = 0;
  const retry = (async (_url: string, init?: RequestInit) => {
    n++;
    if (new Headers(init?.headers).has("Add-Padding"))
      throw new TypeError("blocked");
    return new Response(`${PASSWORD_SHA1.slice(5)}:5`, { status: 200 });
  }) as unknown as typeof fetch;
  assert.equal(await isPasswordLeaked("password", retry), true);
  assert.equal(n, 2);

  const offline = (async () => {
    throw new TypeError("Failed to fetch");
  }) as unknown as typeof fetch;
  assert.equal(await isPasswordLeaked("password", offline), false);

  const down = (async () =>
    new Response("", { status: 503 })) as unknown as typeof fetch;
  assert.equal(await isPasswordLeaked("password", down), false);
  assert.equal(await isPasswordLeaked("", offline), false);
});

function backendWith(checked: string[], leaked: boolean) {
  const supabaseCalls: string[] = [];
  const fetcher = (async (input: RequestInfo | URL) => {
    supabaseCalls.push(String(input));
    return new Response("{}", { status: 500 });
  }) as typeof fetch;
  const backend = new SupabaseBackend(
    "https://proj.supabase.co",
    "sb_publishable_test_key",
    undefined,
    fetcher,
    {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      checkLeakedPassword: async (pw) => {
        checked.push(pw);
        return leaked;
      },
    },
  );
  return { backend, supabaseCalls };
}

test("sign up and password reset refuse a leaked password before calling Supabase", async () => {
  const checked: string[] = [];
  const { backend, supabaseCalls } = backendWith(checked, true);
  for (const attempt of [
    () => backend.signUp("someone@example.test", "leaked-1"),
    () => backend.confirmPasswordReset("", "leaked-1", "leaked-1"),
  ]) {
    await assert.rejects(attempt, (e: unknown) => {
      assert.ok(e instanceof BackendError);
      assert.equal(e.message, LEAKED_PASSWORD_MESSAGE);
      assert.equal(e.fields.password?.code, "leaked_password");
      return true;
    });
  }
  assert.deepEqual(checked, ["leaked-1", "leaked-1"]);
  assert.deepEqual(supabaseCalls, []);
});

test("mismatched passwords are reported before the leak check runs", async () => {
  const checked: string[] = [];
  const { backend } = backendWith(checked, true);
  await assert.rejects(
    () => backend.confirmPasswordReset("", "a-1", "b-2"),
    /do not match/,
  );
  assert.deepEqual(checked, []);
});
