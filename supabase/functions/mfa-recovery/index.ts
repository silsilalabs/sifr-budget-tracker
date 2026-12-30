// Supabase Edge Function: mfa-recovery
// Signs a person back in with a recovery code after they lose their authenticator phone.
//
// Auth: the JWT from a password sign-in that still waits for the authenticator step (aal1).
// The code is checked by qadr_mfa_recovery_redeem() (20270101000400_mfa_recovery_codes.sql),
// which uses it up and locks out repeated guesses. Then the person's authenticators are
// removed with the admin API, so the same session counts as fully signed in, with two-factor
// sign-in off until they set it up again.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { authenticatedUserId } from "../fx-rate/validate.ts";
import { redeemRecoveryCode } from "./logic.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return jsonResponse({ error: "Server is not configured." }, 503);
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const userId = await authenticatedUserId(req.headers.get("authorization"), (jwt) => admin.auth.getUser(jwt));
  if (!userId) return jsonResponse({ error: "Sign in with your password first." }, 401);

  const text = await req.text();
  if (text.length > 2_000) return jsonResponse({ error: "That request is too large." }, 413);
  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(text || "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body." }, 400);
  }

  try {
    const result = await redeemRecoveryCode(body, {
      async redeem(code) {
        const { data, error } = await admin.rpc("qadr_mfa_recovery_redeem", { p_user: userId, p_code: code });
        if (error) throw error;
        return String(data);
      },
      async listFactorIds() {
        const { data, error } = await admin.auth.admin.mfa.listFactors({ userId });
        if (error) throw error;
        return (data?.factors ?? []).map((f) => f.id);
      },
      async deleteFactor(id) {
        const { error } = await admin.auth.admin.mfa.deleteFactor({ id, userId });
        if (error) throw error;
      },
      async reset() {
        const { error } = await admin.rpc("qadr_mfa_recovery_reset", { p_user: userId });
        if (error) throw error;
      },
    });
    return jsonResponse(result.body, result.status);
  } catch (e) {
    console.error("mfa-recovery failed", e instanceof Error ? e.message : e);
    return jsonResponse({ error: "Recovery isn't available right now. Try again in a minute." }, 500);
  }
});
