// Pure helpers for crash-report, kept apart so tests can run them without Deno.
import type { CrashReport } from "../../../src/crashReport.ts";

/** The alert text for the app owner. Holds only what the cleaned report holds. */
export function crashAlert(report: CrashReport, brand: string): {
  subject: string;
  text: string;
  push: { title: string; body: string; url: string; tag: string };
} {
  const where = report.where ? ` on ${report.where}` : "";
  const platform = report.platform === "android" ? "Android" : "the website";
  const headline = `${report.name}: ${report.message}`.slice(0, 160);
  const subject = `${brand}: new crash on ${platform}`;
  const text = [
    `A crash that hasn't been seen before (or was marked fixed) happened on ${platform}${where}.`,
    "",
    headline,
    "",
    `Version: ${report.version}`,
    `Kind: ${report.kind}`,
    "",
    report.stack || "(no code locations)",
    "",
    "See every crash in Settings > Crash reports.",
  ].join("\n");
  return {
    subject,
    text,
    push: {
      title: subject,
      body: headline,
      url: "/?settings=crashes",
      tag: "crash-report",
    },
  };
}

/** Reads the request body: one report, or { reports: [...] }. */
export function reportsFromBody(body: unknown, max: number): unknown[] {
  if (!body || typeof body !== "object") return [];
  const list = (body as { reports?: unknown }).reports;
  return (Array.isArray(list) ? list : [body]).slice(0, max);
}
