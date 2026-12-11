import type {
  ID,
  PlanDiffExerciseSets,
  PlannedSet,
  WorkoutDetail,
  WorkoutExerciseDetail,
  WorkoutPlanDiff,
} from './contracts';
import { normalizeReps } from './plan';
import { diffPlan } from './services/planChanges';

/** The day as it is now: only the planned weights are read from it (the snapshots lack them). */
export interface PlannedDayForDiff {
  exercises: { id: ID; plannedSets: Pick<PlannedSet, 'weightKg'>[] }[];
}

/**
 * Whether a completed `done` falls outside the planned reps: a number ("5") means exactly that, a
 * range ("8-10") its bounds; AMRAP, free text and empty never count as a change.
 */
function repsOutside(planned: string, done: number): boolean {
  const text = normalizeReps(planned);
  if (/^\d+$/.test(text)) return done !== Number(text);
  const range = /^(\d+)-(\d+)$/.exec(text);
  if (range) return done < Number(range[1]) || done > Number(range[2]);
  return false;
}

function setChanges(
  item: { plannedExerciseId: ID; exerciseId: ID; sets: number },
  we: WorkoutExerciseDetail,
  plannedWeights: (number | undefined)[] | undefined,
): PlanDiffExerciseSets | undefined {
  const sets = [...we.sets].sort((a, b) => a.setIndex - b.setIndex);
  const planned = sets.slice(0, item.sets);
  const change: PlanDiffExerciseSets = {
    plannedExerciseId: item.plannedExerciseId,
    exerciseId: we.exerciseId,
    added: Math.max(0, sets.length - item.sets),
    missing: item.sets - planned.filter((s) => s.completed).length,
    repsChanged: [],
    durationChanged: [],
    weightChanged: [],
  };
  planned.forEach((set, i) => {
    if (!set.completed) return;
    const text = we.plannedSetReps[i];
    if (text !== undefined && set.reps !== undefined && repsOutside(text, set.reps)) {
      change.repsChanged.push({ setIndex: i, planned: text, done: String(set.reps) });
    }
    const target = we.plannedSetDurations?.[i];
    if (
      target !== undefined &&
      set.durationSeconds !== undefined &&
      set.durationSeconds !== target
    ) {
      change.durationChanged.push({
        setIndex: i,
        planned: String(target),
        done: String(set.durationSeconds),
      });
    }
    const weight = plannedWeights?.[i];
    if (weight !== undefined && set.weightKg !== undefined && set.weightKg !== weight) {
      change.weightChanged.push({
        setIndex: i,
        planned: String(weight),
        done: String(set.weightKg),
      });
    }
  });
  const any =
    change.added > 0 ||
    change.missing > 0 ||
    change.repsChanged.length > 0 ||
    change.durationChanged.length > 0 ||
    change.weightChanged.length > 0;
  return any ? change : undefined;
}

/**
 * What changed against the plan (docs/V3-PLAN.md §5): a pure comparison of a workout with its own
 * snapshots (`planSnapshot`, `planGroupsSnapshot`, the per-exercise plannedSetReps/Durations),
 * reusing the "Actualizar <día>" diff for added, removed, order and groups. `plannedDay` (the
 * routine day now) is only needed for planned weights. Undefined for a free workout or one
 * without a plan snapshot.
 */
export function computePlanDiff(
  workout: WorkoutDetail,
  plannedDay?: PlannedDayForDiff,
): WorkoutPlanDiff | undefined {
  const snapshot = workout.planSnapshot;
  if (workout.kind !== 'routine' || snapshot === undefined) return undefined;
  const diff = diffPlan(workout, snapshot, workout.planGroupsSnapshot);
  const byPlanned = new Map<ID, WorkoutExerciseDetail>();
  for (const we of workout.exercises) {
    if (we.plannedExerciseId !== undefined) byPlanned.set(we.plannedExerciseId, we);
  }
  const weightsOf = new Map(
    (plannedDay?.exercises ?? []).map((p) => [p.id, p.plannedSets.map((s) => s.weightKg)]),
  );
  const ordered = [...snapshot].sort((a, b) => a.order - b.order);

  const skippedExercises: WorkoutPlanDiff['skippedExercises'] = [];
  const swappedExercises: WorkoutPlanDiff['swappedExercises'] = [];
  const sets: PlanDiffExerciseSets[] = [];
  for (const item of ordered) {
    const we = byPlanned.get(item.plannedExerciseId);
    if (!we || we.sets.length === 0) continue; // removed: reported by `removed`
    if (we.exerciseId !== item.exerciseId) {
      swappedExercises.push({
        plannedExerciseId: item.plannedExerciseId,
        from: item.exerciseId,
        to: we.exerciseId,
      });
    }
    if (we.skipped) {
      skippedExercises.push({
        plannedExerciseId: item.plannedExerciseId,
        exerciseId: we.exerciseId,
      });
      continue;
    }
    const change = setChanges(item, we, weightsOf.get(item.plannedExerciseId));
    if (change) sets.push(change);
  }

  const addedExercises = diff.added.map((a) => ({
    workoutExerciseId: a.workoutExerciseId,
    exerciseId: a.exerciseId,
  }));
  const g = diff.groups;
  const groupsChanged =
    g.added.length + g.removed.length + g.restsChanged.length + g.membersChanged.length > 0;
  return {
    addedExercises,
    removedExercises: diff.removed,
    skippedExercises,
    swappedExercises,
    sets,
    reordered: diff.reordered,
    groupsChanged,
    asPlanned:
      addedExercises.length === 0 &&
      diff.removed.length === 0 &&
      skippedExercises.length === 0 &&
      swappedExercises.length === 0 &&
      sets.length === 0 &&
      !diff.reordered &&
      !groupsChanged,
  };
}
