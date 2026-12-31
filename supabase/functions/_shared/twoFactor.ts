// Two-factor sign-in for Edge Functions that act for a signed-in person.
// Same rule as public.qadr_mfa_ok() in 20270101000600_require_two_factor.sql: a person with
// a verified authenticator must send a token that passed the authenticator step (aal2).
// mfa-recovery is the one function that takes a password-only token on purpose.

/** Error code the app recognises to show the authenticator prompt again. */
export const MFA_REQUIRED_CODE = "sifr_aal2_required";
export const MFA_REQUIRED_MESSAGE = "Enter the code from your authenticator app to continue.";

/** The `aal` claim of a JWT that getUser already checked, or "" if it can't be read. */
export function jwtAal(jwt: string): string {
  try {
    const part = jwt.split(".")[1] ?? "";
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=");
    const claims = JSON.parse(atob(base64)) as { aal?: unknown };
    return typeof claims.aal === "string" ? claims.aal : "";
  } catch {
    return "";
  }
}

/** True when the person has two-factor sign-in on but this token skipped the code. */
export function needsAuthenticatorStep(
  jwt: string,
  user: { factors?: Array<{ status?: string | null }> | null } | null | undefined,
): boolean {
  const hasVerified = (user?.factors ?? []).some((f) => f?.status === "verified");
  return hasVerified && jwtAal(jwt) !== "aal2";
}
