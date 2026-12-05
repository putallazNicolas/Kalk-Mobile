import type { PreviousSet, WeightUnit } from '@gym/core';

import { formatWeekdayShort, formatWeight } from './format';
import { formatSet } from './formatSet';

/** "jue 8" (local time): when the exercise was last done. */
export function formatLastDate(iso: string): string {
  const d = new Date(iso);
  return `${formatWeekdayShort(d)} ${d.getDate()}`;
}

/**
 * How the exercise went last time: "3 series · 30 kg × 10" or "3 series · 0:45". Equal sets show
 * the set (with its unit); otherwise "n series · 30 kg" with the heaviest (design/S7 §2).
 */
export function formatLastSets(sets: PreviousSet[], unit: WeightUnit): string {
  if (sets.length === 0) return '';
  const texts = sets.map((s) => formatSet(s, unit));
  const head = seriesLabel(sets.length);
  if (texts.every((t) => t === texts[0])) return `${head} · ${texts[0]}`;
  const heaviest = Math.max(...sets.map((s) => s.weightKg ?? 0));
  return heaviest <= 0 ? head : `${head} · ${formatWeight(heaviest, unit)}`;
}

/** "3 series" / "1 serie". */
export function seriesLabel(count: number): string {
  return count === 1 ? '1 serie' : `${count} series`;
}
