import type {
  CoachStudentExercise,
  CoachWorkoutDetailResponse,
  PlanDiffExerciseSets,
  Workout,
  WorkoutExercise,
  WorkoutPlanDiff,
  WorkoutSet,
  WeightUnit,
} from '@gym/core';

import { formatNumber, kgToUnit } from '../format';
import { formatSet } from '../formatSet';
import { formatDurationLabel } from '@gym/core';

/** How many things differ from the program: the number of «N cambios» (design/P5 «3 cambios»). */
export function changeCount(diff: WorkoutPlanDiff | null | undefined): number {
  if (!diff) return 0;
  // A set that changed in several ways (weight and reps) is one change.
  const sets = diff.sets.reduce(
    (n, s) =>
      n +
      s.added +
      s.missing +
      new Set([...s.repsChanged, ...s.durationChanged, ...s.weightChanged].map((c) => c.setIndex))
        .size,
    0,
  );
  return (
    diff.addedExercises.length +
    diff.removedExercises.length +
    diff.skippedExercises.length +
    diff.swappedExercises.length +
    sets +
    (diff.reordered ? 1 : 0) +
    (diff.groupsChanged ? 1 : 0)
  );
}

/** «3 cambios», «1 cambio». */
export function changesLabel(n: number): string {
  return n === 1 ? '1 cambio' : `${n} cambios`;
}

export interface DiffSetRow {
  key: string;
  /** 1-based number shown at the left. */
  number: number;
  /** What the student did, via formatSet; «—» for a set left undone. */
  done: string;
  completed: boolean;
  /** An orange dot: this set differs from the plan. */
  changed: boolean;
  /** «plan 100 × 5» under a changed set, when the plan is known. */
  plan?: string;
  /** Added with «+ Serie»: the AGREGÓ pill. */
  added: boolean;
}

export interface DiffExercise {
  key: string;
  name: string;
  skipped: boolean;
  /** An exercise the student added to the day. */
  addedExercise: boolean;
  /** «+1 serie» pill, when sets were added to a planned exercise. */
  extraSets: number;
  /** Fewer sets than planned or undone ones: «−1 serie». */
  missingSets: number;
  rows: DiffSetRow[];
  note?: string;
}

export interface DiffView {
  name: string;
  startedAt: string;
  durationSeconds: number | null;
  changes: number;
  outsideProgram: boolean;
  exercises: DiffExercise[];
  /** The student's note of the day (Workout.notes). */
  dayNote?: string;
}

function rowsOf<T>(detail: CoachWorkoutDetailResponse, entity: string): T[] {
  return detail.changes
    .filter((c) => c.entity === entity && c.deletedAt === null && c.payload !== null)
    .map((c) => c.payload as unknown as T);
}

function planText(
  change: { planned: string } | undefined,
  kind: 'weight' | 'reps' | 'duration',
  we: WorkoutExercise,
  index: number,
  weightChange: { planned: string } | undefined,
  unit: WeightUnit,
): string | undefined {
  const reps = we.plannedSetReps[index];
  const seconds = we.plannedSetDurations?.[index];
  const w = weightChange ? Number(weightChange.planned) : undefined;
  const load = w !== undefined && w > 0 ? `${formatNumber(kgToUnit(w, unit))} ${unit}` : undefined;
  if (!change && !weightChange) return undefined;
  const target =
    kind === 'duration' || (seconds !== undefined && reps === undefined)
      ? seconds !== undefined
        ? formatDurationLabel(seconds)
        : undefined
      : reps;
  const parts = [load, target].filter((p): p is string => p !== undefined);
  return parts.length ? `plan ${parts.join(' × ')}` : undefined;
}

/** The detail of a student's workout, ready to draw: every set via `formatSet`, changes marked. */
export function buildDiffView(
  detail: CoachWorkoutDetailResponse,
  exercises: readonly CoachStudentExercise[],
  unit: WeightUnit,
): DiffView | null {
  const [workout] = rowsOf<Workout>(detail, 'workout');
  if (!workout) return null;
  const names = new Map(exercises.map((e) => [e.exerciseId, e.name]));
  const sets = rowsOf<WorkoutSet>(detail, 'workoutSet');
  const diff = detail.planDiff;
  const byPlanned = new Map<string, PlanDiffExerciseSets>(
    (diff?.sets ?? []).map((s) => [s.plannedExerciseId, s]),
  );
  const added = new Set((diff?.addedExercises ?? []).map((a) => a.workoutExerciseId));
  const out: DiffExercise[] = rowsOf<WorkoutExercise>(detail, 'workoutExercise')
    .sort((a, b) => a.order - b.order)
    .map((we) => {
      const mine = sets
        .filter((s) => s.workoutExerciseId === we.id)
        .sort((a, b) => a.setIndex - b.setIndex);
      const change = we.plannedExerciseId ? byPlanned.get(we.plannedExerciseId) : undefined;
      const addedExercise = added.has(we.id) || we.origin === 'added';
      const rows = mine.map((s, i): DiffSetRow => {
        const reps = change?.repsChanged.find((c) => c.setIndex === i);
        const dur = change?.durationChanged.find((c) => c.setIndex === i);
        const wgt = change?.weightChanged.find((c) => c.setIndex === i);
        const changed = Boolean(reps ?? dur ?? wgt);
        const plan = planText(reps ?? dur, dur ? 'duration' : 'reps', we, i, wgt, unit);
        return {
          key: s.id,
          number: i + 1,
          done: s.completed || we.skipped ? formatSet(s, unit) : '—',
          completed: s.completed,
          changed,
          ...(changed && plan ? { plan } : {}),
          added: !addedExercise && we.plannedSets > 0 && i >= we.plannedSets,
        };
      });
      return {
        key: we.id,
        name: names.get(we.exerciseId) ?? 'Ejercicio',
        skipped: we.skipped,
        addedExercise,
        extraSets: change?.added ?? 0,
        missingSets: change?.missing ?? 0,
        rows,
        ...(we.note ? { note: we.note } : {}),
      };
    });
  return {
    name: workout.name,
    startedAt: workout.startedAt,
    durationSeconds: workout.finishedAt
      ? Math.max(
          0,
          Math.round((Date.parse(workout.finishedAt) - Date.parse(workout.startedAt)) / 1000),
        )
      : null,
    changes: changeCount(diff),
    outsideProgram: detail.outsideProgram,
    exercises: out,
    ...(workout.notes ? { dayNote: workout.notes } : {}),
  };
}
