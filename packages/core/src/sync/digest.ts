import {
  WORKOUT_DIGEST_VERSION,
  type ID,
  type Workout,
  type WorkoutDigest,
  type WorkoutDigestBests,
  type WorkoutDigestExercise,
  type WorkoutExercise,
  type WorkoutGroup,
  type WorkoutSet,
  type WorkoutSetAccessory,
} from '../contracts';
import { groupLabels } from '../groups';
import { computePlanDiff, type PlannedDayForDiff } from '../planDiff';
import { EXERCISE_SEED, seedExerciseId } from '../seed';
import { combinationOf } from '../services/accessoryRecords';
import {
  bestSetOf,
  bestTimeSetOf,
  completedSets,
  durationSeconds,
  maxE1rmOf,
  maxWeightOf,
  timedFrontOf,
  timedSecondsOf,
  volumeOf,
} from '../services/stats';

/*
 * The one place that turns a workout into its "resumen liviano" (docs/V2-PLAN.md §9). Pure: no
 * SQLite, Expo or React Native, so the Cloudflare Worker bundles it as is. Every number comes from
 * services/stats.ts, the code behind getWorkoutSummary and getExerciseProgress.
 */

export interface WorkoutDigestInput {
  workout: Workout;
  workoutExercises: WorkoutExercise[];
  /** Soft-deleted groups are ignored. */
  workoutGroups: WorkoutGroup[];
  workoutSets: WorkoutSet[];
  /** The accessories of the sets (rows of workout_set_accessory). */
  workoutSetAccessories: WorkoutSetAccessory[];
  /** The exercises the workout uses; only `usesLoad` matters (timed sets carry a weight). */
  exercises: { id: ID; usesLoad?: boolean }[];
  /** "Now" for a workout still in progress (its duration runs to it). Default: its start. */
  now?: string;
  /** The routine day now, for the planned weights of `planDiff` (weightChanged). Optional. */
  plannedDay?: PlannedDayForDiff;
}

const bestsOf = (sets: WorkoutSet[], usesLoad: boolean): WorkoutDigestBests => ({
  maxWeightKg: maxWeightOf(sets),
  maxE1rmKg: maxE1rmOf(sets),
  timedFront: timedFrontOf(sets, usesLoad),
});

export function computeWorkoutDigest(input: WorkoutDigestInput): WorkoutDigest {
  const { workout } = input;
  const accessoriesOfSet = new Map<ID, ID[]>();
  for (const link of input.workoutSetAccessories) {
    accessoriesOfSet.set(link.workoutSetId, [
      ...(accessoriesOfSet.get(link.workoutSetId) ?? []),
      link.accessoryId,
    ]);
  }
  const setsOf = new Map<ID, WorkoutSet[]>();
  for (const set of [...input.workoutSets].sort((a, b) => a.setIndex - b.setIndex)) {
    const accessoryIds = accessoriesOfSet.get(set.id);
    const withAccessories = accessoryIds ? { ...set, accessoryIds } : set;
    setsOf.set(set.workoutExerciseId, [
      ...(setsOf.get(set.workoutExerciseId) ?? []),
      withAccessories,
    ]);
  }
  const usesLoadOf = new Map(input.exercises.map((e) => [e.id, e.usesLoad === true]));
  const tracked = workout.accessoriesTracked === true;

  const exercises = [...input.workoutExercises].sort((a, b) => a.order - b.order);
  const liveGroups = input.workoutGroups.filter((g) => g.deletedAt === undefined);
  const labelOf = new Map(
    groupLabels(exercises, liveGroups).flatMap((l) => Object.entries(l.memberLabels)),
  );

  const digestExercises: WorkoutDigestExercise[] = exercises.map((we) => {
    const sets = setsOf.get(we.id) ?? [];
    const usesLoad = usesLoadOf.get(we.exerciseId) === true;
    const bestSet = bestSetOf(sets);
    const bestTimeSet = bestTimeSetOf(sets, usesLoad);
    const done = completedSets(sets);
    const combos = new Map<string, { ids: ID[]; sets: WorkoutSet[] }>();
    for (const set of done) {
      const ids = combinationOf(set);
      const key = ids.join('|');
      combos.set(key, { ids, sets: [...(combos.get(key)?.sets ?? []), set] });
    }
    const label = we.groupId === undefined ? undefined : labelOf.get(we.id);
    return {
      workoutExerciseId: we.id,
      exerciseId: we.exerciseId,
      order: we.order,
      totalSets: sets.length,
      completedSets: done.length,
      volumeKg: volumeOf(sets),
      durationSecondsTotal: timedSecondsOf(sets),
      skipped: we.skipped,
      ...(bestSet ? { bestSet } : {}),
      ...(bestTimeSet ? { bestTimeSet } : {}),
      bests: bestsOf(sets, usesLoad),
      ...(tracked
        ? {
            byAccessories: [...combos.entries()]
              .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
              .map(([, c]) => ({ accessoryIds: c.ids, ...bestsOf(c.sets, usesLoad) })),
          }
        : {}),
      ...(we.note !== undefined ? { note: we.note } : {}),
      ...(label !== undefined ? { groupLabel: label } : {}),
    };
  });

  const allSets = exercises.flatMap((we) => setsOf.get(we.id) ?? []);
  // V3 (docs/V3-PLAN.md §5): what changed against the plan, from the workout's own snapshots.
  const planDiff = computePlanDiff(
    {
      ...workout,
      exercises: exercises.map((we) => ({ ...we, sets: setsOf.get(we.id) ?? [] })),
      groups: liveGroups,
    },
    input.plannedDay,
  );
  return {
    version: WORKOUT_DIGEST_VERSION,
    workoutId: workout.id,
    kind: workout.kind,
    name: workout.name,
    startedAt: workout.startedAt,
    ...(workout.finishedAt !== undefined ? { finishedAt: workout.finishedAt } : {}),
    durationSeconds: durationSeconds(
      workout.startedAt,
      workout.finishedAt ?? input.now ?? workout.startedAt,
    ),
    completedSets: completedSets(allSets).length,
    totalSets: allSets.length,
    volumeKg: volumeOf(allSets),
    timedSecondsTotal: timedSecondsOf(allSets),
    exerciseCount: digestExercises.filter((e) => e.completedSets > 0).length,
    accessoriesTracked: tracked,
    exercises: digestExercises,
    ...(planDiff !== undefined ? { planDiff } : {}),
  };
}

/** One row as it travels (a SyncChange without the stamps): what the server holds per row. */
export interface DigestSyncRow {
  entity: string;
  payload: Record<string, unknown> | null;
}

const isLive = (row: DigestSyncRow): row is DigestSyncRow & { payload: Record<string, unknown> } =>
  row.payload !== null && (row.payload.deletedAt === undefined || row.payload.deletedAt === null);

/**
 * For the server: rebuilds the input from the live rows of ONE workout as they travel (payloads
 * exactly as `readPending` produces them) plus the `exercise` rows they reference, and computes the
 * digest. Rows of other entities and tombstones are ignored. Null when there is no live
 * "workout" row.
 */
export function digestFromSyncRows(
  rows: DigestSyncRow[],
  options: { now?: string; plannedDay?: PlannedDayForDiff } = {},
): WorkoutDigest | null {
  const live = rows.filter(isLive);
  const of = <T>(entity: string): T[] =>
    live.filter((r) => r.entity === entity).map((r) => r.payload as unknown as T);
  const [workout] = of<Workout>('workout');
  if (!workout) return null;
  const workoutExercises = of<WorkoutExercise>('workoutExercise');
  // Catalog exercises nobody edited are never uploaded (every phone seeds them): known from the seed.
  const exercises = of<{ id: ID; usesLoad?: boolean }>('exercise');
  const known = new Set(exercises.map((e) => e.id));
  for (const item of EXERCISE_SEED) {
    const id = seedExerciseId(item.key);
    if (!known.has(id) && workoutExercises.some((we) => we.exerciseId === id)) {
      exercises.push({ id, usesLoad: item.usesLoad === true });
    }
  }
  return computeWorkoutDigest({
    workout,
    workoutExercises,
    workoutGroups: of<WorkoutGroup>('workoutGroup'),
    workoutSets: of<WorkoutSet>('workoutSet'),
    workoutSetAccessories: of<WorkoutSetAccessory>('workoutSetAccessory'),
    exercises,
    ...(options.now !== undefined ? { now: options.now } : {}),
    ...(options.plannedDay !== undefined ? { plannedDay: options.plannedDay } : {}),
  });
}
