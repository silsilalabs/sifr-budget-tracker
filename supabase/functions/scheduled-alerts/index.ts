// Supabase Edge Function: scheduled-alerts
// Sends the bill and budget alerts people choose in Settings > Notifications: upcoming
// and overdue recurring items, budgets at 80% and over 100%, and the weekly summary.
// What to send is decided in src/scheduledAlerts.ts; this file loads the data and
// delivers by email (SMTP secrets, as notify-test) and Web Push (VAPID secrets, as
// push-test). Push alerts are also kept in qadr_notification_log with their text, where
// the Android app picks them up as phone notifications.
//
// Called every hour by pg_cron (supabase/setup/scheduled_alerts_cron.sql) with the header
//   x-alerts-secret: <Vault secret sifr_alerts_secret>
// Deploy with verify_jwt = false (the secret is the check), from the repository's root,
// since it imports code from src/: `supabase functions deploy scheduled-alerts`.
//
// Each alert is claimed in qadr_notification_log (unique per person and key) before it
// is sent, so an hour that runs twice, or overlaps the next, never sends a copy. Web
// Push has a second claim (channel webpush), so a browser can be retried on its own.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";
import webpush from "npm:web-push@3.6.7";
import {
  alertChannels,
  alertRateNeeds,
  alertsFromDate,
  isQuietHour,
  localClock,
  planAlerts,
  wantsAnyAlert,
  type AlertPrefs,
  type AlertsSnapshot,
  type PlannedAlert,
} from "../../../src/scheduledAlerts.ts";
import { prepareRates, publicRateProvider, type CachedRate } from "../api/rates.ts";
import { isAllowedPushEndpoint } from "../push-test/validate.ts";
import { BRAND_COLORS, BRAND_NAME } from "../_shared/brand.ts";

/** People handled in one run; the rest wait for the next hour. */
const MAX_PEOPLE = 200;

type Person = AlertPrefs & { user_id: string; email: string | null };

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function emailFor(alert: PlannedAlert, appUrl: string) {
  const base = appUrl.trim().replace(/\/+$/, "");
  const manage = base ? `${base}/?settings=notifications` : "";
  const subject = `${BRAND_NAME}: ${alert.body}`.slice(0, 200);
  const footer = manage
    ? `<p style="margin-top:24px;font-size:12px;color:${BRAND_COLORS.muted};">Change or turn off these emails in <a href="${escapeHtml(manage)}" style="color:${BRAND_COLORS.primary};">${BRAND_NAME} Settings</a>.</p>`
    : `<p style="margin-top:24px;font-size:12px;color:${BRAND_COLORS.muted};">Change or turn off these emails in ${BRAND_NAME} Settings, under Notifications.</p>`;
  const html =
    `<!doctype html><html><body style="font-family:Inter,system-ui,Segoe UI,Roboto,sans-serif;color:${BRAND_COLORS.text};line-height:1.5;max-width:560px;margin:0 auto;padding:20px;">` +
    `<h2 style="margin:0 0 12px;font-size:18px;color:${BRAND_COLORS.primary};">${escapeHtml(alert.title)}</h2>` +
    alert.details.map((line) => `<p style="margin:0 0 8px;">${escapeHtml(line)}</p>`).join("") +
    footer +
    "</body></html>";
  const text =
    `${alert.title}\n\n${alert.details.join("\n")}\n\n` +
    (manage ? `Change or turn off these emails: ${manage}` : `Change or turn off these emails in ${BRAND_NAME} Settings, under Notifications.`);
  return { subject, html, text };
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ message: "Method not allowed." }, 405);
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return json({ message: "Server is not configured." }, 503);
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: allowed } = await admin.rpc("qadr_alerts_secret_matches", {
    p_secret: req.headers.get("x-alerts-secret") ?? "",
  });
  if (allowed !== true) return json({ message: "Not allowed." }, 401);

  const { data: people, error: peopleErr } = await admin.rpc("qadr_alerts_users");
  if (peopleErr) {
    console.error("scheduled-alerts: qadr_alerts_users failed", peopleErr.code);
    return json({ message: "Could not read notification settings." }, 500);
  }

  // Email and push are each optional: without their secrets that channel is skipped.
  const smtpHost = Deno.env.get("SMTP_HOST") ?? "";
  const smtpFrom = Deno.env.get("SMTP_FROM") ?? "";
  const smtpPort = Number(Deno.env.get("SMTP_PORT") ?? "465");
  const smtpUser = Deno.env.get("SMTP_USER") ?? "";
  const mailer = smtpHost && smtpFrom
    ? nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: smtpUser ? { user: smtpUser, pass: Deno.env.get("SMTP_PASS") ?? "" } : undefined,
    })
    : null;
  const vapid = {
    publicKey: Deno.env.get("VAPID_PUBLIC_KEY") ?? "",
    privateKey: Deno.env.get("VAPID_PRIVATE_KEY") ?? "",
    subject: Deno.env.get("VAPID_SUBJECT") ?? "",
  };
  const webPushReady = Boolean(vapid.publicKey && vapid.privateKey && vapid.subject);
  if (webPushReady) webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  const appUrl = Deno.env.get("APP_URL") ?? "";

  const cachedRates = async (pairs: { from: string; to: string }[], since: string, until: string): Promise<CachedRate[]> => {
    const { data, error } = await admin
      .from("qadr_fx_rates")
      .select("base, quote, rate_date, rate, provider")
      .in("base", [...new Set(pairs.map((p) => p.from))])
      .in("quote", [...new Set(pairs.map((p) => p.to))])
      .gte("rate_date", since)
      .lte("rate_date", until)
      .order("rate_date", { ascending: false })
      .limit(1000);
    return error ? [] : ((data ?? []) as CachedRate[]);
  };

  const now = new Date();
  const counts = { people: 0, emailed: 0, pushed: 0, skipped: 0, failed: 0 };

  // Past MAX_PEOPLE, each hour starts further along the list, so everyone gets a turn.
  const everyone = (people ?? []) as Person[];
  const start = everyone.length > MAX_PEOPLE ? (now.getUTCHours() * MAX_PEOPLE) % everyone.length : 0;
  const batch = [...everyone.slice(start), ...everyone.slice(0, start)].slice(0, MAX_PEOPLE);
  for (const person of batch) {
    try {
      if (!wantsAnyAlert(person)) continue;
      const clock = localClock(person.timezone, now);
      if (isQuietHour(clock.hour)) {
        counts.skipped++;
        continue;
      }
      const channels = alertChannels(person).filter((c) => c === "push" || (c === "email" && mailer && person.email));
      if (!channels.length) continue;
      counts.people++;

      const { data: snapshot, error: snapErr } = await admin.rpc("qadr_alerts_snapshot", {
        p_user: person.user_id,
        p_from: alertsFromDate(clock.date),
      });
      if (snapErr || !snapshot) throw new Error(`qadr_alerts_snapshot: ${snapErr?.code ?? "empty"}`);
      const data = snapshot as AlertsSnapshot;
      const lookup = await prepareRates(alertRateNeeds(data, person.user_id), cachedRates, publicRateProvider());
      const planned = planAlerts(data, person, person.user_id, clock.date, lookup);
      if (!planned.length) continue;

      let subs: { id: string; endpoint: string; p256dh: string; auth: string }[] | null = null;
      for (const alert of planned) {
        for (const channel of channels) {
          const dedupKey = `${channel}:${alert.key}`;
          const email = channel === "email" ? emailFor(alert, appUrl) : null;
          // The claim: a second run for the same key fails here and sends nothing.
          const { error: claimErr } = await admin.from("qadr_notification_log").insert({
            user_id: person.user_id,
            dedup_key: dedupKey,
            channel,
            event_type: alert.kind,
            period_key: alert.period,
            subject: (email ? email.subject : alert.title).slice(0, 200),
            body: alert.body.slice(0, 400),
          });
          if (claimErr) continue;

          if (channel === "email" && email && mailer && person.email) {
            try {
              await mailer.sendMail({ from: smtpFrom, to: person.email, ...email });
              counts.emailed++;
            } catch (err) {
              // Release the claim so the next hour tries again.
              console.error("scheduled-alerts: email failed", String(err).slice(0, 200));
              await admin.from("qadr_notification_log").delete()
                .eq("user_id", person.user_id).eq("dedup_key", dedupKey);
              counts.failed++;
            }
            continue;
          }

          // Push: the log row stays either way, since the Android app reads it. Browsers
          // get their own claim, released when no browser got it, so the next hour retries.
          if (!webPushReady) continue;
          const browserKey = `webpush:${alert.key}`;
          const { error: browserErr } = await admin.from("qadr_notification_log").insert({
            user_id: person.user_id,
            dedup_key: browserKey,
            channel: "webpush",
            event_type: alert.kind,
            period_key: alert.period,
            subject: alert.title.slice(0, 200),
          });
          if (browserErr) continue;
          if (subs === null) {
            const { data: rows } = await admin
              .from("qadr_push_subscriptions")
              .select("id, endpoint, p256dh, auth")
              .eq("user_id", person.user_id)
              .limit(50);
            subs = (rows ?? []).filter((s) => isAllowedPushEndpoint(s.endpoint));
          }
          const message = JSON.stringify({
            title: alert.title,
            body: alert.body,
            url: "/",
            tag: `qadr-${alert.key}`.slice(0, 64),
          });
          let delivered = 0;
          let retry = false;
          for (const sub of [...subs]) {
            try {
              await webpush.sendNotification(
                { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
                message,
                { TTL: 12 * 3600 },
              );
              counts.pushed++;
              delivered++;
            } catch (err) {
              const status = (err as { statusCode?: number }).statusCode ?? 0;
              if (status === 404 || status === 410) {
                await admin.from("qadr_push_subscriptions").delete().eq("id", sub.id);
                subs = subs.filter((s) => s.id !== sub.id);
              } else {
                console.error("scheduled-alerts: push failed", status);
                retry = true;
              }
            }
          }
          if (retry && delivered === 0) {
            await admin.from("qadr_notification_log").delete()
              .eq("user_id", person.user_id).eq("dedup_key", browserKey);
            counts.failed++;
          }
        }
      }
    } catch (err) {
      // The error's name only: never anyone's data.
      counts.failed++;
      console.error("scheduled-alerts: person failed", err instanceof Error ? err.message.slice(0, 120) : "unknown");
    }
  }

  return json({ ok: true, ...counts });
});
