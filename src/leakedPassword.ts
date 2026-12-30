/**
 * Checks a new password against Have I Been Pwned's list of passwords seen in
 * data breaches (https://haveibeenpwned.com/Passwords). It's free and needs no
 * API key.
 *
 * The password never leaves the device. We hash it with SHA-1, send only the
 * first 5 hex characters of the hash, and get back every leaked hash that
 * starts with them (padded with fake entries so the reply size gives nothing
 * away). The match is done here. This is the "k-anonymity" range lookup that
 * Supabase's own Pro-plan check uses too.
 *
 * Run it on submit only, never as the user types: a check per keystroke would
 * hand the service hashes of every partial password.
 */

export const PWNED_RANGE_URL = "https://api.pwnedpasswords.com/range/";

export const LEAKED_PASSWORD_MESSAGE =
  "This password has appeared in a data breach, so it's easy for others to guess. Please choose a different one.";

export type LeakedPasswordCheck = (password: string) => Promise<boolean>;

export async function sha1Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-1",
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  )
    .join("")
    .toUpperCase();
}

/** True if `suffix` is listed in a range reply with a count above zero. */
export function rangeHasSuffix(body: string, suffix: string): boolean {
  const want = suffix.toUpperCase();
  for (const line of body.split("\n")) {
    const [hash, count] = line.trim().split(":");
    if (hash?.toUpperCase() === want && Number(count) > 0) return true;
  }
  return false;
}

/**
 * Returns true only when the password is known to be leaked. Any failure
 * (offline, timeout, service down, blocked by the network) returns false, so
 * nobody is stopped from signing up or changing a password because the check
 * couldn't run.
 */
export async function isPasswordLeaked(
  password: string,
  fetcher: typeof fetch = (input, init) => fetch(input, init),
  timeoutMs = 5000,
): Promise<boolean> {
  if (!password) return false;
  try {
    const hash = await sha1Hex(password);
    const prefix = hash.slice(0, 5);
    const suffix = hash.slice(5);
    const url = `${PWNED_RANGE_URL}${prefix}`;
    let response: Response;
    try {
      response = await fetcher(url, {
        headers: { "Add-Padding": "true" },
        signal: AbortSignal.timeout(timeoutMs),
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
    } catch {
      // A browser can refuse the padding header; retry as a plain request.
      response = await fetcher(url, {
        signal: AbortSignal.timeout(timeoutMs),
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
    }
    if (!response.ok) return false;
    return rangeHasSuffix(await response.text(), suffix);
  } catch {
    return false;
  }
}
