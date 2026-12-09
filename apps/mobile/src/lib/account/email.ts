/** Trim and lower-case what the person typed. Emails are not case sensitive for login. */
export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * A cheap shape check for design/A2 "Revisá el email: parece incompleto.": something before and
 * after one "@", and a dot in the domain with text on both sides. The server has the last word.
 */
export function isPlausibleEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(normalizeEmail(value));
}
