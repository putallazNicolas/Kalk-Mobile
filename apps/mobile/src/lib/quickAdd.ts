import { formatDurationLabel, type PreviousSet, type WeightUnit } from '@gym/core';

import { formatNumber, formatWeekdayShort, kgToUnit } from './format';

/** "jue 8" (local time): when the exercise was last done. */
export function formatLastDate(iso: string): string {
  const d = new Date(iso);
  return `${formatWeekdayShort(d)} ${d.getDate()}`;
}

/**
 * How the exercise went last time: "3 × 10 · 30 kg" or "3 × 0:45". Equal sets collapse into
 * "n × value"; otherwise "n series" (design/S7 §2, RecentExerciseRow).
 */
export function formatLastSets(sets: PreviousSet[], unit: WeightUnit): string {
  if (sets.length === 0) return '';
  const values = sets.map((s) =>
    s.durationSeconds !== undefined ? formatDurationLabel(s.durationSeconds) : String(s.reps ?? ''),
  );
  const same = values.every((v) => v === values[0]);
  const head = same ? `${sets.length} × ${values[0]}` : `${sets.length} series`;
  const heaviest = Math.max(...sets.map((s) => s.weightKg ?? 0));
  if (heaviest <= 0) return head;
  return `${head} · ${formatNumber(kgToUnit(heaviest, unit))} ${unit}`;
}

/** "3 series" / "1 serie". */
export function seriesLabel(count: number): string {
  return count === 1 ? '1 serie' : `${count} series`;
}
