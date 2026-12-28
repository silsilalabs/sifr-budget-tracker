/*
 * Intl formatters are slow to build (tens of microseconds each, far more on a
 * phone) and the app formats hundreds of amounts and dates per screen. Build
 * each distinct formatter once and reuse it.
 */
const numberFormats = new Map<string, Intl.NumberFormat>();
const dateFormats = new Map<string, Intl.DateTimeFormat>();

function keyOf(locale: string | undefined, options: object | undefined): string {
  return `${locale ?? ""}|${options ? JSON.stringify(options) : ""}`;
}

export function cachedNumberFormat(
  locale?: string,
  options?: Intl.NumberFormatOptions,
): Intl.NumberFormat {
  const key = keyOf(locale, options);
  let format = numberFormats.get(key);
  if (!format) {
    format = new Intl.NumberFormat(locale, options);
    numberFormats.set(key, format);
  }
  return format;
}

export function cachedDateTimeFormat(
  locale?: string,
  options?: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const key = keyOf(locale, options);
  let format = dateFormats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, options);
    dateFormats.set(key, format);
  }
  return format;
}
