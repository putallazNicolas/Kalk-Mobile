import {
  executionOrder,
  type ExecutionStep,
  type PreviousPerformance,
  type RestReason,
  type WeightUnit,
  type WorkoutDetail,
  type WorkoutExerciseDetail,
  type WorkoutSet,
} from '@gym/core';

import { inputToKg, inputToReps } from './format';
import { formatSet, type SetValues } from './formatSet';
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

/** "Press banca + Sentadilla búlgara": the full member names, the screen wraps and ellipsizes. */
export function groupShortName(names: string[]): string {
  return names.map((n) => n.trim()).join(' + ');
}

/** What the person did last time in a set slot (undefined when that slot was not done). */
export function previousSetValues(
  previous: PreviousPerformance | null | undefined,
  setIndex: number,
  timed: boolean,
): SetValues | undefined {
  const s = previous?.sets.find((p) => p.setIndex === setIndex);
  if (!s) return undefined;
  if (timed) {
    return s.durationSeconds === undefined
      ? undefined
      : { durationSeconds: s.durationSeconds, weightKg: s.weightKg };
  }
  if (s.reps === undefined && s.weightKg === undefined) return undefined;
  return { weightKg: s.weightKg, reps: s.reps };
}

/** Last time in a set slot, with its unit ("80 kg × 8", "0:45", "12 reps"). */
export function previousCell(
  previous: PreviousPerformance | null | undefined,
  setIndex: number,
  unit: WeightUnit,
  timed: boolean,
): string | undefined {
  const values = previousSetValues(previous, setIndex, timed);
  return values && formatSet(values, unit);
}

/** The numbers of a done cell: what is typed in the panel, else what the set saved. */
export function doneSetValues(
  set: WorkoutSet,
  input: { kg: string; reps: string } | undefined,
  unit: WeightUnit,
  timed: boolean,
): SetValues {
  if (timed) return { durationSeconds: set.durationSeconds, weightKg: set.weightKg };
  return {
    weightKg: input?.kg ? inputToKg(input.kg, unit) : set.weightKg,
    reps: input?.reps ? inputToReps(input.reps) : set.reps,
  };
}

/** The value of a done cell as text with its unit: "80 kg × 8", "0:45", "12 reps". */
export function doneCell(
  set: WorkoutSet,
  input: { kg: string; reps: string } | undefined,
  unit: WeightUnit,
  timed: boolean,
): string {
  return formatSet(doneSetValues(set, input, unit, timed), unit);
}

/** Best set of a member, as "80 kg × 8" or "0:45" (undefined when it has none). */
export function bestText(
  exercise: WorkoutExerciseDetail,
  unit: WeightUnit,
  timed: boolean,
): string | undefined {
  if (timed) {
    const t = bestCompletedTimeSet(exercise);
    return t?.durationSeconds === undefined ? undefined : formatSet(t, unit);
  }
  const b = bestCompletedSet(exercise);
  if (!b || b.reps === undefined) return undefined;
  return formatSet(b, unit);
}
