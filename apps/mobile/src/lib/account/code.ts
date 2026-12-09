import { LOGIN_CODE_LENGTH } from '@gym/core';

/** What the code field keeps while typing: digits only, at most 6. */
export function sanitizeCode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, LOGIN_CODE_LENGTH);
}

const PASTED_CODE = new RegExp(`(?<!\\d)\\d{${LOGIN_CODE_LENGTH}}(?!\\d)`);

/**
 * The code inside something pasted (or offered by the clipboard): "482913", "482 913", "482-913",
 * or a sentence with a six-digit number in it. Null when there is no code, so "Pegar" only shows
 * when it would work.
 */
export function parsePastedCode(text: string | null | undefined): string | null {
  if (!text) return null;
  const compact = text.trim().replace(/(?<=\d)[\s-]+(?=\d)/g, '');
  return PASTED_CODE.exec(compact)?.[0] ?? null;
}

/**
 * A code is sent on its own the moment it reaches 6 digits (typing the sixth, pasting, or the
 * keyboard's "Desde Mail"): never again while it only changes between 6 digits and 6 digits.
 */
export function shouldAutoSubmit(previous: string, next: string): boolean {
  return next.length === LOGIN_CODE_LENGTH && previous.length < LOGIN_CODE_LENGTH;
}

/** The six boxes: one digit per box, "" for the empty ones. */
export function codeDigits(code: string): string[] {
  return Array.from({ length: LOGIN_CODE_LENGTH }, (_, i) => code[i] ?? '');
}
