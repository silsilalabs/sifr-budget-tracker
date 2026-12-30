// Crash reports: what a report holds and how it is cleaned before it leaves the
// device. Pure code with no imports, so the crash-report Edge Function runs the
// same cleaning again on the server (supabase/functions/crash-report).
//
// A report never holds an account, a user id, an email, an amount, a payee or
// message text. It has the kind of error, a cleaned message, the code location
// (file names and line numbers of the app's own code), the page's name and the
// app version. See docs/crash-reports.md.

export type CrashPlatform = "web" | "android";
/** render: a page failed to draw. error: an uncaught error. promise: an unhandled rejection. native: the Android app itself crashed. */
export type CrashKind = "render" | "error" | "promise" | "native";

export interface CrashReport {
  platform: CrashPlatform;
  kind: CrashKind;
  /** Error type, such as TypeError or java.lang.IllegalStateException. */
  name: string;
  message: string;
  /** Code locations only, one per line. */
  stack: string;
  /** The page the person was on, such as "Overview". */
  where: string;
  version: string;
}

export const CRASH_LIMITS = {
  name: 80,
  message: 300,
  stack: 2000,
  frames: 12,
  where: 40,
  version: 40,
  /** Reports one request may carry. */
  batch: 5,
  /** Request body size, in characters. */
  body: 16_000,
} as const;

const PLATFORMS: readonly CrashPlatform[] = ["web", "android"];
const KINDS: readonly CrashKind[] = ["render", "error", "promise", "native"];

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** Drops control characters and squeezes spaces. */
function tidy(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s{2,}/g, " ").trim();
}

/**
 * Takes anything that could be personal out of an error message: quoted
 * values, emails, links, ids, numbers and long words. Short single-quoted
 * names stay ("reading 'amount'"), since those are names from the code.
 */
export function scrubMessage(raw: string): string {
  let text = tidy(raw);
  text = text.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "<email>");
  text = text.replace(/\b(?:https?|wss?|file|content|blob):\/\/[^\s'"`<>)]+/gi, (url) => {
    const file = /\/assets\/([\w.-]+\.(?:js|css|mjs))(?=$|[?#:])/i.exec(url);
    return file ? `/assets/${file[1]}` : "<url>";
  });
  text = text.replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "<id>");
  text = text.replace(/"(?:[^"\\]|\\.)*"|“[^”]*”|`[^`]*`/g, '"<text>"');
  // Single-quoted names stay only where the browser puts a name from the code
  // there ("reading 'amount'", "'foo' is not defined"); any other quoted value
  // could be data, such as a payee.
  text = text.replace(/'([^'\\]*)'/g, (whole, inner: string, at: number, all: string) => {
    if (!/^[A-Za-z_$][\w$.]{0,39}$/.test(inner)) return "'<text>'";
    const before = all.slice(Math.max(0, at - 24), at);
    const after = all.slice(at + whole.length, at + whole.length + 24);
    const codeName =
      /\b(?:reading|setting|property|properties|method|function|token|export|named|variable|identifier|module|of type)\s*$/i.test(before) ||
      /^\s*(?:is not (?:defined|a function|a constructor|iterable|valid)|has already been declared|of (?:undefined|null))/i.test(after);
    return codeName ? whole : "'<text>'";
  });
  // Long tokens are usually data (keys, base64, joined text), not words.
  text = text.replace(/[^\s#<>"'(),:;[\]{}]{41,}/g, "<long>");
  text = text.replace(/[+-]?\d[\d,._:/ -]*\d|\d/g, "#");
  return clip(text, CRASH_LIMITS.message);
}

/** Error type names: letters, digits, dots, $ and _ only. */
export function cleanErrorName(raw: string): string {
  const name = tidy(raw).replace(/[^\w.$]/g, "");
  return clip(name || "Error", CRASH_LIMITS.name);
}

/** Drops a build hash from a file name: index-Bx3k_9aQ.js becomes index.js. */
function withoutHash(file: string): string {
  // Vite's hashes are 8 URL-safe characters, which can include - and _.
  return file.replace(/-[A-Za-z0-9_-]{8}(?=\.(?:js|mjs|css)$)/, "");
}

/**
 * Turns a stack trace (Chrome, Firefox, Safari or Java) into code locations
 * only: "function @ file.js:line:column", or "at com.x.Y.method(File.kt:12)".
 * Message lines, which may repeat the message, are dropped.
 */
export function compactStack(raw: string): string {
  const frames: string[] = [];
  for (const line0 of raw.split(/\r?\n/)) {
    if (frames.length >= CRASH_LIMITS.frames) break;
    const line = line0.trim();
    if (!line) continue;
    // Java / Kotlin: at com.silsilalabs.qadr.sms.Foo.bar(Foo.kt:42)
    const java = /^at ([\w$.<>-]+)\(([\w$.-]+(?::\d+)?|Native Method|Unknown Source)\)$/.exec(line);
    if (java) {
      frames.push(`at ${java[1]}(${java[2]})`);
      continue;
    }
    const caused = /^Caused by: ([\w$.]+)/.exec(line);
    if (caused) {
      frames.push(`Caused by: ${cleanErrorName(caused[1])}`);
      continue;
    }
    // JavaScript: "at fn (url:1:2)", "at url:1:2", "fn@url:1:2", "url:1:2"
    const js = /^(?:at\s+)?(?:(.*?)\s*[@(]\s*)?([^\s()@]+?):(\d+)(?::(\d+))?\)?$/.exec(line);
    if (!js) continue;
    const [, fnRaw = "", location, row, col] = js;
    if (/^(?:chrome|moz|safari(?:-web)?)-extension:/i.test(location)) {
      frames.push("<extension>");
      continue;
    }
    const path = location.replace(/[?#].*$/, "");
    const file = withoutHash(path.split("/").pop() || "");
    if (!/^[\w.-]{1,80}$/.test(file)) continue;
    const fn = fnRaw.replace(/^async\s+/, "").replace(/[^\w$.<>[\]]/g, "").slice(0, 60);
    frames.push(`${fn ? `${fn} @ ` : ""}${file}:${row}${col ? `:${col}` : ""}`);
  }
  return clip(frames.join("\n"), CRASH_LIMITS.stack);
}

const str = (value: unknown) => (typeof value === "string" ? value : "");

/**
 * Checks and cleans a report from anywhere (the app or a request body). Null
 * when it isn't a report. Safe to run twice: cleaning a clean report changes
 * nothing.
 */
export function sanitizeCrashReport(input: unknown): CrashReport | null {
  if (!input || typeof input !== "object") return null;
  const row = input as Record<string, unknown>;
  const platform = PLATFORMS.find((p) => p === row.platform);
  const kind = KINDS.find((k) => k === row.kind);
  if (!platform || !kind) return null;
  const where = tidy(str(row.where)).replace(/[^\w .-]/g, "");
  const version = tidy(str(row.version)).replace(/[^\w.+-]/g, "");
  return {
    platform,
    kind,
    name: cleanErrorName(str(row.name)),
    message: scrubMessage(str(row.message)),
    stack: compactStack(str(row.stack)),
    where: clip(where, CRASH_LIMITS.where),
    version: clip(version || "unknown", CRASH_LIMITS.version),
  };
}

/**
 * The text that decides which reports count as the same crash: the kind, the
 * error type, the message with its numbers gone, and the first code location
 * without line numbers (those change with every build).
 */
export function crashGroupKey(report: CrashReport): string {
  const first = report.stack.split("\n").find((f) => f && f !== "<extension>") ?? "";
  const place = first.replace(/:\d+(?::\d+)?\)?$/, "").replace(/\(([\w$.-]+?)(?::\d+)?\)$/, "($1)");
  return [report.platform, report.kind, report.name, report.message, place].join("|");
}

/** Errors that say nothing useful or don't come from the app. */
export function isNoiseError(name: string, message: string, stack: string): boolean {
  const text = `${name}: ${message}`;
  if (/^(?:Error: )?Script error\.?$/i.test(text.trim())) return true;
  if (/ResizeObserver loop/i.test(text)) return true;
  if (/AbortError|The user aborted a request|signal is aborted/i.test(text)) return true;
  // Downloads of app parts that failed: offline, or an update replaced the file.
  if (/dynamically imported module|Importing a module script failed|ChunkLoadError|Unable to preload CSS|Failed to fetch|NetworkError|Load failed/i.test(text)) return true;
  // Every frame is in a browser extension.
  const frames = compactStack(stack).split("\n").filter(Boolean);
  return frames.length > 0 && frames.every((f) => f === "<extension>");
}
