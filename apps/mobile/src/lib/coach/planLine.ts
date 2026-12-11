import { summarizePlannedSets, type PlannedSet, type RepsMode, type WeightUnit } from '@gym/core';

import { formatNumber, kgToUnit } from '../format';

/** What a planned exercise needs to be summarized (a PlannedExercise or a ProgramDoc exercise). */
export interface PlanLike {
  repsMode: RepsMode;
  plannedSets: readonly PlannedSet[];
}

/** «100 kg», «100 · 105 kg» for the planned loads, or null when any set has no load. */
export function plannedWeights(sets: readonly PlannedSet[], unit: WeightUnit): string | null {
  if (sets.length === 0) return null;
  const weights = sets.map((s) => s.weightKg);
  if (!weights.every((w) => w !== undefined && w > 0)) return null;
  const label = weights.map((w) => formatNumber(kgToUnit(w ?? 0, unit)));
  const same = label.every((l) => l === label[0]);
  return `${same ? label[0] : label.join(' · ')} ${unit}`;
}

/** «3 × 5 · 100 kg»: the plan of an exercise with its load when the coach planned one. */
export function planLine(plan: PlanLike, unit: WeightUnit): string {
  const weights = plannedWeights(plan.plannedSets, unit);
  const summary = summarizePlannedSets({
    repsMode: plan.repsMode,
    plannedSets: [...plan.plannedSets],
  });
  return weights ? `${summary} · ${weights}` : summary;
}
