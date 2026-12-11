/**
 * Conversion between "reps" and "time" tracking (design/S7 §4). Used by the SQLite migration
 * (seed exercises that become timed) and by `changeTrackingType`, so both apply the same rules.
 */
import {
  DEFAULT_SET_DURATION_SECONDS,
  SET_DURATION_MAX_SECONDS,
  type PlannedSet,
  type TrackingType,
} from './contracts';
import { clampPlannedDuration, plannedRepsToNumber, plannedWeightOf } from './plan';

/** A planned reps string -> a target duration: a plain number is rounded to 5 s, else 0:30. */
export function plannedRepsToDuration(reps: string): number {
  const n = plannedRepsToNumber(reps);
  return n === null ? DEFAULT_SET_DURATION_SECONDS : clampPlannedDuration(n);
}

/** Reps done -> seconds done: clamped to 1..SET_DURATION_MAX_SECONDS. */
export function repsToSeconds(reps: number): number {
  return Math.min(Math.max(Math.trunc(reps) || 1, 1), SET_DURATION_MAX_SECONDS);
}

/** Planned sets of an exercise whose tracking type changes to `to`. */
export function convertPlannedSets(plannedSets: PlannedSet[], to: TrackingType): PlannedSet[] {
  return plannedSets.map((s) =>
    to === 'time'
      ? {
          reps: '',
          durationSeconds: s.durationSeconds ?? plannedRepsToDuration(s.reps),
          ...plannedWeightOf(s.weightKg),
        }
      : {
          reps: s.durationSeconds !== undefined ? String(s.durationSeconds) : s.reps,
          ...plannedWeightOf(s.weightKg),
        },
  );
}

/** Per-set planned reps of a workout snapshot -> planned durations. */
export function repsListToDurations(plannedSetReps: string[]): number[] {
  return plannedSetReps.map(plannedRepsToDuration);
}
