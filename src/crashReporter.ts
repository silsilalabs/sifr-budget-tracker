// Sends crash reports from the app to the crash-report Edge Function. No
// sign-in token goes with them, so a report can't be tied to an account.
// People can turn this off in Settings > Crash reports.
import {
  CRASH_LIMITS,
  crashGroupKey,
  isNoiseError,
  sanitizeCrashReport,
  type CrashKind,
  type CrashPlatform,
  type CrashReport,
} from "./crashReport.ts";

const OFF_KEY = "sifr.crashReports.off";
const QUEUE_KEY = "sifr.crashReports.queue";
/** Reports one page load sends at most, so a crash loop can't flood the server. */
const MAX_PER_LOAD = 10;

interface Target {
  endpoint: string;
  key: string;
  platform: CrashPlatform;
  version: string;
}

let target: Target | null = null;
let where = "";
let sent = 0;
const seen = new Set<string>();

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function crashReportsEnabled(): boolean {
  return storage()?.getItem(OFF_KEY) !== "1";
}

export function setCrashReportsEnabled(on: boolean): void {
  const s = storage();
  if (!s) return;
  if (on) s.removeItem(OFF_KEY);
  else {
    s.setItem(OFF_KEY, "1");
    s.removeItem(QUEUE_KEY);
  }
}

/** The page the person is on, sent with a report. */
export function setCrashContext(page: string): void {
  where = page;
}

function readQueue(): CrashReport[] {
  try {
    const list = JSON.parse(storage()?.getItem(QUEUE_KEY) ?? "[]");
    return Array.isArray(list) ? list.map(sanitizeCrashReport).filter((r): r is CrashReport => r !== null) : [];
  } catch {
    return [];
  }
}

function writeQueue(list: CrashReport[]): void {
  try {
    const s = storage();
    if (!s) return;
    if (list.length) s.setItem(QUEUE_KEY, JSON.stringify(list.slice(-CRASH_LIMITS.batch)));
    else s.removeItem(QUEUE_KEY);
  } catch {
    // Storage full or blocked: drop it.
  }
}

async function post(reports: CrashReport[]): Promise<boolean> {
  if (!target || !reports.length) return true;
  try {
    const res = await fetch(target.endpoint, {
      method: "POST",
      keepalive: true,
      credentials: "omit",
      headers: { "Content-Type": "application/json", apikey: target.key },
      body: JSON.stringify({ reports: reports.slice(0, CRASH_LIMITS.batch) }),
    });
    // 4xx means the server won't take it; don't keep retrying.
    return res.ok || (res.status >= 400 && res.status < 500);
  } catch {
    return false;
  }
}

function send(report: CrashReport): void {
  if (!target) return;
  void post([report]).then((ok) => {
    if (!ok) writeQueue([...readQueue(), report]);
  });
}

function describe(error: unknown): { name: string; message: string; stack: string } {
  if (error instanceof Error) return { name: error.name, message: error.message, stack: error.stack ?? "" };
  if (error && typeof error === "object") {
    const e = error as Record<string, unknown>;
    return {
      name: typeof e.name === "string" ? e.name : "Error",
      message: typeof e.message === "string" ? e.message : "Non-error value thrown",
      stack: typeof e.stack === "string" ? e.stack : "",
    };
  }
  // A thrown string or number may be anything, so only its type is kept.
  return { name: "Error", message: `Non-error value thrown (${typeof error})`, stack: "" };
}

/** Builds and cleans a report. Null when it's noise. Exported for tests. */
export function buildCrashReport(
  error: unknown,
  kind: CrashKind,
  context: { platform: CrashPlatform; version: string; where?: string; extraStack?: string },
): CrashReport | null {
  const { name, message, stack } = describe(error);
  if (isNoiseError(name, message, stack)) return null;
  return sanitizeCrashReport({
    platform: context.platform,
    kind,
    name,
    message,
    stack: [stack, context.extraStack].filter(Boolean).join("\n"),
    where: context.where ?? "",
    version: context.version,
  });
}

/** Reports one error, once per page load for each kind of crash. */
export function reportCrash(error: unknown, kind: CrashKind, extraStack?: string): void {
  if (!target || !crashReportsEnabled() || sent >= MAX_PER_LOAD) return;
  const report = buildCrashReport(error, kind, { ...target, where, extraStack });
  if (!report) return;
  const key = crashGroupKey(report);
  if (seen.has(key)) return;
  seen.add(key);
  sent++;
  send(report);
}

/** Sends a report that was already built, such as an Android crash saved on the phone. */
export function reportPrepared(input: unknown): void {
  if (!target || !crashReportsEnabled() || sent >= MAX_PER_LOAD) return;
  const report = sanitizeCrashReport(input);
  if (!report) return;
  sent++;
  send(report);
}

/**
 * Starts reporting: catches uncaught errors and rejections, and sends reports
 * that couldn't go out last time. Does nothing without a Supabase address.
 */
export function installCrashReporter(options: {
  supabaseUrl: string | undefined;
  key: string | undefined;
  platform: CrashPlatform;
  version: string;
}): void {
  const url = options.supabaseUrl?.trim().replace(/\/+$/, "");
  const key = options.key?.trim();
  if (target || !url || !key || typeof window === "undefined") return;
  target = {
    endpoint: `${url}/functions/v1/crash-report`,
    key,
    platform: options.platform,
    version: options.version,
  };
  window.addEventListener("error", (event) => {
    // Failed <script>/<img> loads have no error and are network problems.
    if (!event.error && !event.message) return;
    reportCrash(event.error ?? { name: "Error", message: event.message, stack: "" }, "error");
  });
  window.addEventListener("unhandledrejection", (event) => {
    reportCrash(event.reason, "promise");
  });
  const flush = () => {
    if (!crashReportsEnabled()) return writeQueue([]);
    const queued = readQueue();
    if (!queued.length) return;
    writeQueue([]);
    void post(queued).then((ok) => {
      if (!ok) writeQueue([...readQueue(), ...queued]);
    });
  };
  window.addEventListener("online", flush);
  setTimeout(flush, 5000);
}

/** Changes the version sent with reports, once the native app has said what it is. */
export function setCrashVersion(version: string): void {
  if (target && version) target.version = version;
}
