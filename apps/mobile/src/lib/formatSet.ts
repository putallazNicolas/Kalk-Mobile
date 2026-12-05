import { formatDurationLabel, type WeightUnit } from '@gym/core';

import { formatNumber, kgToUnit } from './format';

/** The numbers of a done set, as stored (weight in kg). */
export interface SetValues {
  weightKg?: number;
  reps?: number;
  durationSeconds?: number;
}

/** Pieces of a set text, so a narrow cell can style the unit apart (see `formatSet`). */
export interface SetParts {
  /** Weight in the display unit ("17,5"); null with no load. */
  weight: string | null;
  /** Unit of that weight; null with no load. */
  unit: WeightUnit | null;
  /** What was done: reps ("11", "—" when unknown) or a time ("0:45"). */
  value: string;
  /** Reps without a load ("12 reps"): bodyweight sets have nothing before the number. */
  bodyweightReps: boolean;
}

/** The single place that turns the numbers of a set into the parts of its text. */
export function setParts(set: SetValues, unit: WeightUnit): SetParts {
  const loaded = set.weightKg !== undefined && set.weightKg > 0;
  const weight = loaded ? formatNumber(kgToUnit(set.weightKg ?? 0, unit)) : null;
  if (set.durationSeconds !== undefined) {
    return {
      weight,
      unit: loaded ? unit : null,
      value: formatDurationLabel(set.durationSeconds),
      bodyweightReps: false,
    };
  }
  return {
    weight,
    unit: loaded ? unit : null,
    value: set.reps === undefined ? '—' : String(set.reps),
    bodyweightReps: !loaded && set.reps !== undefined,
  };
}

/**
 * The text of a done set, always with its unit so "10 × 11" is never ambiguous:
 * "10 kg × 11", "17,5 kg × 8", "10 lb × 11"; timed "0:45" or "10 kg × 0:45" with a load;
 * bodyweight "12 reps". `compact` is for narrow cells: "20kg×11", "12", "0:45".
 * Not for plan texts ("3 × 8-12" is series × reps of the plan, not a set).
 */
export function formatSet(
  set: SetValues,
  unit: WeightUnit,
  options: { compact?: boolean } = {},
): string {
  const p = setParts(set, unit);
  if (p.weight === null) {
    return p.bodyweightReps && !options.compact ? `${p.value} reps` : p.value;
  }
  return options.compact ? `${p.weight}${p.unit}×${p.value}` : `${p.weight} ${p.unit} × ${p.value}`;
}
