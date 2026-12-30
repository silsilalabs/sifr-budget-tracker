// The decisions behind the mfa-recovery Edge Function, kept apart from Supabase so tests can
// run them. index.ts wires them to the database and the admin API.

export type RedeemStatus = "ok" | "invalid" | "none" | "locked";

export interface RecoveryDeps {
  /** qadr_mfa_recovery_redeem(): uses up the code if it is good. */
  redeem(code: string): Promise<RedeemStatus | string>;
  /** Ids of every second-step factor the person has (authenticators and any other kind). */
  listFactorIds(): Promise<string[]>;
  deleteFactor(id: string): Promise<void>;
  /** qadr_mfa_recovery_reset(): drops the rest of the person's codes. */
  reset(): Promise<void>;
}

export interface RecoveryResult {
  status: number;
  body: { ok: true; removed: number } | { error: string; code: string };
}

/** A code as people type it: letters and digits, any case, any spacing. */
export function cleanRecoveryCode(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 64) return null;
  const clean = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return clean.length === 10 ? clean : null;
}

export async function redeemRecoveryCode(body: Record<string, unknown>, deps: RecoveryDeps): Promise<RecoveryResult> {
  const code = cleanRecoveryCode(body.code);
  if (!code) {
    return { status: 400, body: { error: "Enter one of your recovery codes, like ABCDE-23456.", code: "invalid" } };
  }
  const status = await deps.redeem(code);
  if (status === "locked") {
    return {
      status: 429,
      body: { error: "Too many wrong codes. Wait 15 minutes and try again.", code: "locked" },
    };
  }
  if (status === "none") {
    return {
      status: 400,
      body: { error: "This account has no recovery codes left.", code: "none" },
    };
  }
  if (status !== "ok") {
    return { status: 400, body: { error: "That recovery code didn't work.", code: "invalid" } };
  }
  const ids = await deps.listFactorIds();
  for (const id of ids) await deps.deleteFactor(id);
  await deps.reset();
  return { status: 200, body: { ok: true, removed: ids.length } };
}
