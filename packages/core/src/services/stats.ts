import type { BestSet, BestTimeSet, WorkoutSet } from '../contracts';
import { epley } from '../utils';

/** A completed set that carries both weight and reps (usable for volume / e1RM). */
export interface ScoredSet {
  weightKg: number;
  reps: number;
}

export function completedSets(sets: WorkoutSet[]): WorkoutSet[] {
  return sets.filter((s) => s.completed);
}

export function scoredSets(sets: WorkoutSet[]): ScoredSet[] {
  const result: ScoredSet[] = [];
  for (const s of sets) {
    if (s.completed && s.weightKg !== undefined && s.reps !== undefined) {
      result.push({ weightKg: s.weightKg, reps: s.reps });
    }
  }
  return result;
}

/** Σ weightKg × reps over completed sets that have both values. */
export function volumeOf(sets: WorkoutSet[]): number {
  return scoredSets(sets).reduce((sum, s) => sum + s.weightKg * s.reps, 0);
}

/** Completed set with the highest e1RM (ties: heavier weight). Needs reps >= 1. */
export function bestSetOf(sets: WorkoutSet[]): BestSet | undefined {
  let best: BestSet | undefined;
  for (const s of scoredSets(sets)) {
    if (s.reps < 1) continue;
    const e1rmKg = epley(s.weightKg, s.reps);
    if (!best || e1rmKg > best.e1rmKg || (e1rmKg === best.e1rmKg && s.weightKg > best.weightKg)) {
      best = { weightKg: s.weightKg, reps: s.reps, e1rmKg };
    }
  }
  return best;
}

/** Heaviest weight among completed sets with weight and reps >= 1 (0 when none). */
export function maxWeightOf(sets: WorkoutSet[]): number {
  return scoredSets(sets).reduce((m, s) => (s.reps >= 1 ? Math.max(m, s.weightKg) : m), 0);
}

export function maxE1rmOf(sets: WorkoutSet[]): number {
  return bestSetOf(sets)?.e1rmKg ?? 0;
}

/** A completed timed set (S7 §3): it has seconds. */
export interface TimedSet {
  durationSeconds: number;
  weightKg: number;
}

/** Completed sets that carry seconds. `weightKg` is 0 unless the exercise `usesLoad`. */
export function timedSetsOf(sets: WorkoutSet[], usesLoad: boolean): TimedSet[] {
  const result: TimedSet[] = [];
  for (const s of sets) {
    if (s.completed && s.durationSeconds !== undefined) {
      result.push({
        durationSeconds: s.durationSeconds,
        weightKg: usesLoad ? (s.weightKg ?? 0) : 0,
      });
    }
  }
  return result;
}

/** Digest `timedFront` entries as timed sets (`weightKg` is 0 unless the exercise `usesLoad`). */
export function timedSetsOfFront(front: BestTimeSet[], usesLoad: boolean): TimedSet[] {
  return front.map((b) => ({
    durationSeconds: b.durationSeconds,
    weightKg: usesLoad ? (b.weightKg ?? 0) : 0,
  }));
}

/** Σ durationSeconds over completed timed sets. */
export function timedSecondsOf(sets: WorkoutSet[]): number {
  return timedSetsOf(sets, false).reduce((sum, s) => sum + s.durationSeconds, 0);
}

export function toBestTimeSet(s: TimedSet, usesLoad: boolean): BestTimeSet {
  return usesLoad
    ? { durationSeconds: s.durationSeconds, weightKg: s.weightKg }
    : { durationSeconds: s.durationSeconds };
}

/** The longest timed set (ties: heavier). */
function longestOf(sets: TimedSet[]): TimedSet | undefined {
  let best: TimedSet | undefined;
  for (const s of sets) {
    if (
      !best ||
      s.durationSeconds > best.durationSeconds ||
      (s.durationSeconds === best.durationSeconds && s.weightKg > best.weightKg)
    ) {
      best = s;
    }
  }
  return best;
}

/**
 * The completed timed sets that no other completed timed set dominates (G2-3a): another set with
 * weight >= and duration >= and strictly more in one of them. Identical sets count once. Longest
 * first (ties: heavier). Without load only the longest remains.
 */
export function timedFrontOf(sets: WorkoutSet[], usesLoad: boolean): BestTimeSet[] {
  const timed = timedSetsOf(sets, usesLoad);
  const front: TimedSet[] = [];
  for (const s of timed) {
    const dominated = timed.some(
      (e) =>
        e.weightKg >= s.weightKg &&
        e.durationSeconds >= s.durationSeconds &&
        (e.weightKg > s.weightKg || e.durationSeconds > s.durationSeconds),
    );
    const repeated = front.some(
      (e) => e.weightKg === s.weightKg && e.durationSeconds === s.durationSeconds,
    );
    if (!dominated && !repeated) front.push(s);
  }
  return front
    .sort((a, b) => b.durationSeconds - a.durationSeconds || b.weightKg - a.weightKg)
    .map((s) => toBestTimeSet(s, usesLoad));
}

/** Best completed timed set of `sets`: the longest (ties: heavier). */
export function bestTimeSetOf(sets: WorkoutSet[], usesLoad: boolean): BestTimeSet | undefined {
  const best = longestOf(timedSetsOf(sets, usesLoad));
  return best ? toBestTimeSet(best, usesLoad) : undefined;
}

/**
 * Time record (S7 §3, G2-3a): a current timed set is a record unless some earlier set has
 * weight >= and duration >= (without load only the duration counts). Among the record sets the
 * best one (longest, ties heavier) is returned together with the previous best. Undefined when
 * there is no earlier timed set or nothing beats the earlier ones.
 */
export function timeRecordOf(
  current: WorkoutSet[],
  previous: WorkoutSet[],
  usesLoad: boolean,
  /** V2: earlier timed sets known only from a digest (`timedFront` of workouts in the account). */
  digestBefore: BestTimeSet[] = [],
): { record: BestTimeSet; previous: BestTimeSet } | undefined {
  const before = [...timedSetsOf(previous, usesLoad), ...timedSetsOfFront(digestBefore, usesLoad)];
  const previousBest = longestOf(before);
  if (!previousBest) return undefined;
  const records = timedSetsOf(current, usesLoad).filter(
    (s) => !before.some((e) => e.weightKg >= s.weightKg && e.durationSeconds >= s.durationSeconds),
  );
  const best = longestOf(records);
  return best
    ? { record: toBestTimeSet(best, usesLoad), previous: toBestTimeSet(previousBest, usesLoad) }
    : undefined;
}

export function durationSeconds(startIso: string, endIso: string): number {
  const ms = new Date(endIso).getTime() - new Date(startIso).getTime();
  return Math.max(0, Math.floor(ms / 1000));
}

/** Monday 00:00 local time of the week containing `date`. */
export function weekStartOf(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}
