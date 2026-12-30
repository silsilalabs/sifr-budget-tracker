// Supabase Edge Function: crash-report
// Takes crash reports from the app, cleans them again (src/crashReport.ts),
// stores them with qadr_record_crash, and tells the app owner about a crash
// that is new or came back after being marked fixed.
// Migration: 20270101000500_crash_reports.sql. Setup: docs/crash-reports.md.
//
// No sign-in: the app sends reports without a user token, so they can't be
// tied to an account. Deploy with verify_jwt = false.
//
// Alerts go to everyone in qadr_app_admins:
// - by email when SMTP_HOST, SMTP_USER, SMTP_PASS and SMTP_FROM are set
//   (the same secrets notify-test uses), and
// - by push to their saved push subscriptions when VAPID_* secrets are set.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";
import webpush from "npm:web-push@3.6.7";
import { BRAND_NAME } from "../_shared/brand.ts";
import { isAllowedPushEndpoint } from "../push-test/validate.ts";
import { CRASH_LIMITS, crashGroupKey, sanitizeCrashReport, type CrashReport } from "../../../src/crashReport.ts";
import { crashAlert, reportsFromBody } from "./alert.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(status = 202): Response {
  return new Response(status === 202 ? '{"ok":true}' : '{"ok":false}', {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

type Admin = ReturnType<typeof createClient>;

async function alertOwners(admin: Admin, report: CrashReport): Promise<void> {
  const { data: owners } = await admin.from("qadr_app_admins").select("user_id");
  const ids = (owners ?? []).map((o: { user_id: string }) => o.user_id);
  if (!ids.length) return;
  const message = crashAlert(report, BRAND_NAME);

  const host = Deno.env.get("SMTP_HOST");
  const user = Deno.env.get("SMTP_USER");
  const pass = Deno.env.get("SMTP_PASS");
  const from = Deno.env.get("SMTP_FROM");
  if (host && user && pass && from) {
    const port = Number(Deno.env.get("SMTP_PORT") ?? "465");
    const transport = nodemailer.createTransport({ host, port, secure: port === 465, auth: { user, pass } });
    for (const id of ids) {
      const { data } = await admin.auth.admin.getUserById(id);
      const to = data?.user?.email;
      if (!to) continue;
      try {
        await transport.sendMail({ from, to, subject: message.subject, text: message.text });
      } catch (err) {
        console.error("Crash alert email failed", (err as Error).name);
      }
    }
  }

  const publicKey = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
  const privateKey = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
  const subject = Deno.env.get("VAPID_SUBJECT") ?? "";
  if (publicKey && privateKey && subject) {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    const { data: subs } = await admin
      .from("qadr_push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .in("user_id", ids)
      .limit(20);
    for (const sub of subs ?? []) {
      if (!isAllowedPushEndpoint(sub.endpoint)) continue;
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify(message.push),
          { TTL: 86400 },
        );
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode ?? 0;
        if (status === 404 || status === 410) {
          await admin.from("qadr_push_subscriptions").delete().eq("id", sub.id);
        } else {
          console.error("Crash alert push failed", status);
        }
      }
    }
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return reply(405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return reply(503);

  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > CRASH_LIMITS.body) return reply(413);
  const raw = await req.text();
  if (raw.length > CRASH_LIMITS.body) return reply(413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return reply(400);
  }

  const reports = reportsFromBody(body, CRASH_LIMITS.batch)
    .map(sanitizeCrashReport)
    .filter((r): r is CrashReport => r !== null);
  if (!reports.length) return reply(400);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  for (const report of reports) {
    const { data, error } = await admin.rpc("qadr_record_crash", {
      p_platform: report.platform,
      p_kind: report.kind,
      p_name: report.name,
      p_message: report.message,
      p_stack: report.stack,
      p_where: report.where,
      p_version: report.version,
      p_group_key: crashGroupKey(report),
    });
    if (error) {
      console.error("Saving a crash report failed", error.code);
      return reply(503);
    }
    const row = Array.isArray(data) ? data[0] : data;
    if (row?.alert) await alertOwners(admin, report);
  }
  return reply();
});
