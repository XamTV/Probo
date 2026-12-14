const KB = 1024;
const MB = KB * 1024;
const GB = MB * 1024;

/**
 * A size as the import screens print it, in the active locale: "34,2 Mo" in
 * French, "34.2 MB" in English. The unit names come from the browser's own
 * locale data, so no translation key is needed for them.
 *
 * Binary multiples, like the server's ceilings: a limit of 20 MB on the
 * deposit screen must be the 20 MB the server refuses at.
 */
export function formatSize(bytes: number, locale: string): string {
  const [value, unit] =
    bytes >= GB
      ? [bytes / GB, 'gigabyte']
      : bytes >= MB
        ? [bytes / MB, 'megabyte']
        : bytes >= KB
          ? [bytes / KB, 'kilobyte']
          : [bytes, 'byte'];
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit,
    unitDisplay: 'short',
    maximumFractionDigits: 1,
  }).format(value);
}

export function formatNumber(value: number, locale: string, fractionDigits = 0): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: fractionDigits }).format(value);
}

export function formatDateTime(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' }).format(
    new Date(iso),
  );
}
