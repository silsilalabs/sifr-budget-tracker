/* Small SMS helpers the first page needs, kept apart from the SMS engine so the
   website doesn't download the engine up front. */

/** Hides long numbers and email addresses in a message before it is shown. */
export function maskForDisplay(message: string): string {
  return message
    .replace(/\b(\d{2})\d{4,}(\d{2})\b/g, "$1••••$2")
    .replace(/\b[\w.+-]+@[\w-]+\.[\w.]+\b/g, "•••@•••");
}

const SENDER_BANK: [RegExp, string][] = [
  [/adcb/i, "ADCB"],
  [/^liv\b|liv\.?$|\bliv\b/i, "Liv"],
  [/mashreq|neo/i, "Mashreq"],
  [/\bfab\b|fabbank|first ?abu/i, "FAB"],
  [/adib/i, "ADIB"],
  [/\bdib\b|dubai ?islamic/i, "DIB"],
  [/\benbd\b|emirates ?nbd/i, "ENBD"],
];
export function bankFromSender(
  address: string | null | undefined,
): string | null {
  for (const [re, b] of SENDER_BANK)
    if (re.test(String(address || ""))) return b;
  return null;
}

/** Below this confidence, a category guess waits for review. */
export const DEFAULT_REVIEW_THRESHOLD = 0.6;
