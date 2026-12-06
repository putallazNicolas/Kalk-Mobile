/** Small pure helpers shared by repositories, services and the UI. */

const KG_PER_LB = 0.45359237;

let lastIdMs = 0;
let idSequence = 0;

const hex = (value: number, digits: number): string => value.toString(16).padStart(digits, '0');
const randomHex = (digits: number): string =>
  Array.from({ length: digits }, () => Math.floor(Math.random() * 16).toString(16)).join('');

/**
 * Generates a UUID v7 (RFC 9562): 48-bit Unix ms timestamp, so ids sort by creation time (good for
 * SQLite index locality and sync). Ids created in the same millisecond keep a strictly increasing
 * order through a 12-bit counter (the clock never goes backwards here). Math.random based: ids are
 * opaque, not secrets. Older v4 ids stay as they are.
 */
export function newId(now: number = Date.now()): string {
  let ms = Math.max(now, lastIdMs);
  if (ms === lastIdMs) {
    idSequence += 1;
    if (idSequence > 0xfff) {
      ms += 1;
      idSequence = 0;
    }
  } else {
    idSequence = Math.floor(Math.random() * 0x400);
  }
  lastIdMs = ms;
  const time = hex(ms, 12);
  const variant = hex(0x8 | Math.floor(Math.random() * 4), 1);
  return `${time.slice(0, 8)}-${time.slice(8)}-7${hex(idSequence, 3)}-${variant}${randomHex(3)}-${randomHex(12)}`;
}

/** Current time as an ISO 8601 UTC string. */
export function nowIso(now: () => Date = () => new Date()): string {
  return now().toISOString();
}

/** Lowercases and strips accents/diacritics, for case- and accent-insensitive search. */
export function normalizeText(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function kgToLb(kg: number): number {
  return kg / KG_PER_LB;
}

export function lbToKg(lb: number): number {
  return lb * KG_PER_LB;
}

/**
 * Estimated one-rep max (Epley): w * (1 + reps / 30).
 * One rep (or fewer) returns the weight itself; zero or negative reps return 0.
 */
export function epley(weightKg: number, reps: number): number {
  if (reps <= 0) return 0;
  if (reps <= 1) return weightKg;
  return weightKg * (1 + reps / 30);
}
