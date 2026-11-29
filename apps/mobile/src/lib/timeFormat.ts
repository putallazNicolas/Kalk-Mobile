import { formatDurationLabel, type BestTimeSet, type WeightUnit } from '@gym/core';

import { formatNumber, kgToUnit } from './format';

/** Longest time a set can hold: 59:59 in the TimeInput, 1 hour for the stopwatch. */
export const TIME_INPUT_MAX_SECONDS = 59 * 60 + 59;
export const STOPWATCH_MAX_SECONDS = 3600;

/** "0:52", or "10 kg · 0:40" when the record set carried a load. */
export function formatTimeSet(best: BestTimeSet, unit: WeightUnit): string {
  const time = formatDurationLabel(best.durationSeconds);
  if (best.weightKg === undefined || best.weightKg <= 0) return time;
  return `${formatNumber(kgToUnit(best.weightKg, unit))} ${unit} · ${time}`;
}

/** Whole seconds elapsed since `startedAt`, clamped to 1..3600 (what a "Listo" saves). */
export function stopwatchSeconds(startedAt: number, now: number): number {
  return Math.min(Math.max(Math.round((now - startedAt) / 1000), 1), STOPWATCH_MAX_SECONDS);
}

/** Digits only, no leading zeros, at most four (mmss). */
export function timeDigits(text: string): string {
  return text.replace(/\D/g, '').replace(/^0+/, '');
}

/**
 * TimeInput shaping: the digits fill from the right (5 → 0:05, 52 → 0:52, 130 → 1:30, up to
 * 59:59). Seconds above 59 stay at 59. Null while there are no digits.
 */
export function secondsFromDigits(digits: string): number | null {
  if (digits === '') return null;
  const n = Math.min(Number(digits), 5959);
  const minutes = Math.floor(n / 100);
  const seconds = Math.min(n % 100, 59);
  return Math.min(minutes * 60 + seconds, TIME_INPUT_MAX_SECONDS);
}
