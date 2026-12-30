// After signing in with a recovery code, two-factor sign-in is off. The app opens
// Settings and Security asks the person to set it up again, until they do or dismiss it.

const KEY = "sifr.mfa-recovered";

function store(): Storage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}

export function markRecoveredWithCode() {
  try {
    store()?.setItem(KEY, "1");
  } catch {
    /* private mode: the notice is a nicety */
  }
}

export function recoveredWithCode(): boolean {
  try {
    return store()?.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function clearRecoveredNotice() {
  try {
    store()?.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/** Recovery codes as people type them: letters and digits only, shown as XXXXX-XXXXX. */
export function formatRecoveryCodeInput(value: string): string {
  const clean = value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
  return clean.length > 5 ? `${clean.slice(0, 5)}-${clean.slice(5)}` : clean;
}

/** The text file people download to keep their codes. */
export function recoveryCodesFile(appName: string, email: string, codes: string[], made: Date): string {
  return [
    `${appName} recovery codes for ${email}`,
    `Made ${made.toISOString().slice(0, 10)}. Each code works once.`,
    "Use one on the sign-in screen if you lose the phone with your authenticator app.",
    "",
    ...codes,
    "",
  ].join("\n");
}
