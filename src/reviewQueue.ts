/* The one "To review" count and its labels. Kept apart from triageInbox.ts so the
   first page load doesn't pull in the SMS engine. */
import type { CapturedAlert } from "./domain.ts";

export interface CapturedAlertQueueSummary {
  pendingCount: number;
  /** Subset of pending alerts, never added to totalNeedsReview a second time. */
  lowConfidenceCount: number;
  /** Bank messages that could not be read, counted per message (not per format). */
  unparsedCount: number;
  /** Foreign-currency transactions still using an estimated amount. */
  foreignCount: number;
  /** The one "To review" number: pending imports + unread messages + foreign amounts. */
  totalNeedsReview: number;
  bySource: Record<CapturedAlert["source"], number>;
  /** Distinct non-empty batch IDs among pending alerts only. */
  batchCount: number;
  label: string;
}

export type QueueText = (english: string) => string;

/** The short label every review entry point shows, e.g. "10 to review". */
export function capturedAlertQueueLabel(count: number, text: QueueText = (s) => s): string {
  return text("{count} to review").replace("{count}", String(count));
}

const wholeCount = (value: number) =>
  Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;

/**
 * Everything waiting for the person in one summary, so the sidebar, Home,
 * the Android More tab and the review page all show the same number.
 * Unparsed messages are a separate local queue; unknown confidence needs review.
 */
export function summarizeCapturedAlertQueue(
  alerts: readonly CapturedAlert[] | undefined,
  unparsedCount = 0,
  foreignCount = 0,
): CapturedAlertQueueSummary {
  const pending = (alerts ?? []).filter((alert) => alert.status === "pending");
  const bySource = { email: 0, shortcut: 0, sms_native: 0 };
  const batches = new Set<string>();
  let lowConfidenceCount = 0;
  for (const alert of pending) {
    bySource[alert.source]++;
    if (alert.confidence == null || !Number.isFinite(alert.confidence) || alert.confidence < 0.85) lowConfidenceCount++;
    if (alert.batch_id?.trim()) batches.add(alert.batch_id.trim());
  }
  const unparsed = wholeCount(unparsedCount);
  const foreign = wholeCount(foreignCount);
  const totalNeedsReview = pending.length + unparsed + foreign;
  return {
    pendingCount: pending.length, lowConfidenceCount, unparsedCount: unparsed,
    foreignCount: foreign, totalNeedsReview, bySource, batchCount: batches.size,
    label: capturedAlertQueueLabel(totalNeedsReview),
  };
}

/** What makes up the number, in plain words, leaving out the parts that are zero. */
export function capturedAlertQueueDetail(queue: CapturedAlertQueueSummary, text: QueueText = (s) => s): string {
  const parts: string[] = [];
  const add = (count: number, one: string, many: string) => {
    if (count > 0) parts.push(text(count === 1 ? one : many).replace("{count}", String(count)));
  };
  add(queue.pendingCount, "1 new from bank messages", "{count} new from bank messages");
  add(queue.unparsedCount, "1 message we couldn't read", "{count} messages we couldn't read");
  add(queue.foreignCount, "1 foreign amount to confirm", "{count} foreign amounts to confirm");
  return parts.length ? parts.join(" · ") : text("Nothing waiting");
}

export function capturedAlertQueueSources(queue: CapturedAlertQueueSummary, text: QueueText = (s) => s): string {
  const labels = { email: "Email", shortcut: "Shortcut", sms_native: "SMS" };
  return (Object.keys(labels) as CapturedAlert["source"][])
    .filter((source) => queue.bySource[source] > 0)
    .map((source) => `${text(labels[source])}: ${queue.bySource[source]}`).join(" · ");
}
