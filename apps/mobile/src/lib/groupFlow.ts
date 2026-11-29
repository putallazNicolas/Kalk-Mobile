import {
  executionOrder,
  formatDurationLabel,
  type ExecutionStep,
  type PreviousPerformance,
  type RestReason,
  type WeightUnit,
  type WorkoutDetail,
  type WorkoutExerciseDetail,
  type WorkoutSet,
} from '@gym/core';

import { formatNumber, kgToUnit } from './format';
import { DEFAULT_REST_SECONDS } from './rest';
import type { NextUp } from './restNotificationText';
import { bestCompletedSet, bestCompletedTimeSet } from './workoutStats';

/** The order of the whole workout (S8 §2), with the default rest of an ungrouped exercise. */
export function stepsOf(workout: WorkoutDetail): ExecutionStep[] {
  return executionOrder(workout, { defaultRestSeconds: DEFAULT_REST_SECONDS });
}

export interface RestPlan {
  seconds: number;
  reason: RestReason;
  /** What the end-of-rest notification announces; null when nothing is left. */
  next: NextUp | null;
  /** Second line of the rest bar for a group: "A2 · Sentadilla búlgara". */
  sigue?: string;
}

/**
 * What to rest after completing `setId` (already marked completed in `workout`): the seconds and
 * reason of its step, and the next pending step in execution order (wrapping around).
 */
export function restPlanAfter(
  workout: WorkoutDetail,
  setId: string,
  names: Record<string, string>,
): RestPlan | null {
  const steps = stepsOf(workout);
  const i = steps.findIndex((s) => s.setId === setId);
  const step = steps[i];
  if (!step) return null;
  const done = new Set(
    workout.exercises.flatMap((e) => e.sets.filter((s) => s.completed)).map((s) => s.id),
  );
  const target = [...steps.slice(i + 1), ...steps.slice(0, i)].find((s) => !done.has(s.setId));
  const plan: RestPlan = {
    seconds: step.restAfter.seconds,
    reason: step.restAfter.reason,
    next: null,
  };
  if (!target) return plan;
  const exercise = workout.exercises.find((e) => e.id === target.workoutExerciseId);
  if (!exercise) return plan;
  const name = names[exercise.exerciseId] ?? 'Ejercicio';
  plan.next = {
    exerciseName: name,
    setNumber: exercise.sets.findIndex((s) => s.id === target.setId) + 1,
    totalSets: exercise.sets.length,
    newExercise: target.workoutExerciseId !== step.workoutExerciseId,
    ...(target.round !== undefined && target.rounds !== undefined
      ? { round: target.round, rounds: target.rounds }
      : {}),
  };
  if (plan.reason !== 'set') {
    plan.sigue = target.groupLabel ? `${target.groupLabel} · ${name}` : name;
  }
  return plan;
}

/** "DESCANSO", "DESCANSO · ENTRE EJERCICIOS" or "DESCANSO · ENTRE VUELTAS" (S8 §3 RestTimer). */
export function restLabel(reason: RestReason): string {
  if (reason === 'exercise') return 'Descanso · entre ejercicios';
  if (reason === 'round') return 'Descanso · entre vueltas';
  return 'Descanso';
}

/** The key of what folds as one: the group of an exercise, or the exercise itself. */
export function unitKey(workout: WorkoutDetail, exerciseId: string | null): string | null {
  const e = workout.exercises.find((x) => x.id === exerciseId);
  if (!e) return null;
  return e.groupId ?? e.id;
}

/** Every set done: of the exercise, or of every not skipped member of its group. */
export function isUnitDone(workout: WorkoutDetail, exerciseId: string): boolean {
  const e = workout.exercises.find((x) => x.id === exerciseId);
  if (!e) return false;
  const parts =
    e.groupId === undefined
      ? [e]
      : workout.exercises.filter((x) => x.groupId === e.groupId && !x.skipped);
  return parts.every((x) => !x.sets.some((s) => !s.completed));
}

/**
 * Where to scroll so the bottom of the load panel clears the floating rest bar: null when it is
 * already visible. `clearance` is the part of the viewport the bar covers.
 */
export function panelScrollTarget(o: {
  panelBottom: number;
  scrollY: number;
  viewportHeight: number;
  clearance: number;
}): number | null {
  const visibleBottom = o.scrollY + o.viewportHeight - o.clearance;
  if (o.panelBottom <= visibleBottom) return null;
  return Math.max(0, o.panelBottom - (o.viewportHeight - o.clearance));
}

/** Last word of an exercise name, capitalized: "Press banca" → "Banca". */
export function rowName(name: string): string {
  const word = name.trim().split(/\s+/).pop() ?? name;
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** "Banca + búlgara" from the member names (at most three; more end in "+ n"). */
export function groupShortName(names: string[]): string {
  const words = names.map((n) => rowName(n));
  const shown = words
    .slice(0, 3)
    .map((w, i) => (i === 0 ? w : w.charAt(0).toLowerCase() + w.slice(1)));
  const extra = words.length - shown.length;
  return `${shown.join(' + ')}${extra > 0 ? ` + ${extra}` : ''}`;
}

/** m:ss for a time, "—" without one. */
function clockText(seconds: number | undefined): string {
  return seconds === undefined ? '—' : formatDurationLabel(seconds);
}

/** What the person did last time in a set slot, as the cell of the grid shows it. */
export function previousCell(
  previous: PreviousPerformance | null | undefined,
  setIndex: number,
  unit: WeightUnit,
  timed: boolean,
): string | undefined {
  const s = previous?.sets.find((p) => p.setIndex === setIndex);
  if (!s) return undefined;
  if (timed) return s.durationSeconds === undefined ? undefined : clockText(s.durationSeconds);
  if (s.reps === undefined && s.weightKg === undefined) return undefined;
  const w = s.weightKg === undefined ? undefined : formatNumber(kgToUnit(s.weightKg, unit));
  return w === undefined ? String(s.reps) : `${w}×${s.reps ?? '—'}`;
}

/** The value of a done cell: m:ss for time, "80×8" (or just the reps) otherwise. */
export function doneCell(
  set: WorkoutSet,
  input: { kg: string; reps: string } | undefined,
  unit: WeightUnit,
  timed: boolean,
): string {
  if (timed) return clockText(set.durationSeconds);
  const kg =
    input?.kg ||
    (set.weightKg === undefined || set.weightKg <= 0
      ? ''
      : formatNumber(kgToUnit(set.weightKg, unit)));
  const reps = input?.reps || (set.reps === undefined ? '' : String(set.reps));
  return kg ? `${kg}×${reps || '—'}` : reps || '—';
}

/** Best set of a member, as "80 × 8" or "0:45" (undefined when it has none). */
export function bestText(
  exercise: WorkoutExerciseDetail,
  unit: WeightUnit,
  timed: boolean,
): string | undefined {
  if (timed) {
    const t = bestCompletedTimeSet(exercise);
    return t?.durationSeconds === undefined ? undefined : clockText(t.durationSeconds);
  }
  const b = bestCompletedSet(exercise);
  if (!b || b.reps === undefined) return undefined;
  return b.weightKg === undefined
    ? String(b.reps)
    : `${formatNumber(kgToUnit(b.weightKg, unit))} × ${b.reps}`;
}
