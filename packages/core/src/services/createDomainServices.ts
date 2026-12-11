import {
  DEFAULT_SET_DURATION_SECONDS,
  FREE_WORKOUT_DEFAULT_NAME,
  MAX_ACCESSORIES_PER_EXERCISE,
  MAX_PLANNED_SETS,
  NotFoundError,
  ValidationError,
  WorkoutOnlyInAccountError,
  type Accessory,
  type CreateDomainServices,
  type DataSnapshot,
  type DeletionImpactRecord,
  type Exercise,
  type ExerciseProgressPoint,
  type GroupRests,
  type ID,
  type NewWorkoutExerciseInput,
  type NewWorkoutGroupInput,
  type PersonalRecord,
  type PlanChanges,
  type PlannedSet,
  type PreviousPerformance,
  type RecentExercise,
  type RepeatableFreeWorkout,
  type RoutineDayDetail,
  type TrackingType,
  type WeeklyStat,
  type BestSet,
  type BestTimeSet,
  type Workout,
  type WorkoutDetail,
  type WorkoutDigest,
  type WorkoutDigestExercise,
  type WorkoutExercise,
  type WorkoutListItem,
  type WorkoutSet,
  type WorkoutSummary,
  type WorkoutSummaryExercise,
  type WorkoutSummaryGroup,
} from '../contracts';
import { groupLabels } from '../groups';
import { summarizePlannedSets } from '../plan';
import {
  assertEditableWorkout,
  assertExerciseWritable,
  sortAccessoryIds,
  trackingFields,
} from '../rules';
import { digestsOf } from '../sync/digestRepo';
import { convertPlannedSets, repsListToDurations, repsToSeconds } from '../trackingConversion';
import { combinationRecords, setBehind, type DigestCombination } from './accessoryRecords';
import {
  buildExportPayload,
  importResultOf,
  parseImportPayload,
  withoutDeletedWorkouts,
} from './dataExport';
import { freeWorkoutName } from './muscleRegions';
import {
  dayMatchesSnapshot,
  diffPlan,
  hasChanges,
  planChangeItems,
  type GroupPlanDiff,
} from './planChanges';
import {
  bestSetOf,
  bestTimeSetOf,
  completedSets,
  durationSeconds,
  maxE1rmOf,
  maxWeightOf,
  timeRecordOf,
  timedSecondsOf,
  volumeOf,
  weekStartOf,
} from './stats';

const sameGroupRests = (a: GroupRests, b: GroupRests): boolean =>
  a.restBetweenExercisesSeconds === b.restBetweenExercisesSeconds &&
  a.restBetweenRoundsSeconds === b.restBetweenRoundsSeconds;

/** "3 × 10" when every set is the same, "10 · 8 · 6" otherwise. */
function summarizeList(plannedSets: PlannedSet[]): string {
  const first = plannedSets[0];
  const same = plannedSets.every(
    (p) => p.reps === first?.reps && p.durationSeconds === first?.durationSeconds,
  );
  return summarizePlannedSets({ repsMode: same ? 'same' : 'perSet', plannedSets });
}

/**
 * Rewrites, in place, everything that depends on how `exercise` is tracked (S7 §4): its planned
 * sets, the snapshots of its workout exercises and the values of their sets. `exercise` already
 * has the new `trackingType`.
 */
function convertHistory(data: DataSnapshot, exercise: Exercise): void {
  const to: TrackingType = exercise.trackingType;
  data.plannedExercises = data.plannedExercises.map((p) =>
    p.exerciseId === exercise.id ? { ...p, plannedSets: convertPlannedSets(p.plannedSets, to) } : p,
  );
  const converted = new Set<ID>();
  data.workoutExercises = data.workoutExercises.map((we): WorkoutExercise => {
    if (we.exerciseId !== exercise.id) return we;
    converted.add(we.id);
    const { plannedSetDurations, ...rest } = we;
    if (to === 'time') {
      const durations = repsListToDurations(we.plannedSetReps);
      return {
        ...rest,
        plannedReps: summarizeList(durations.map((d) => ({ reps: '', durationSeconds: d }))),
        plannedSetReps: durations.map(() => ''),
        plannedSetDurations: durations,
      };
    }
    const reps = plannedSetDurations ? plannedSetDurations.map(String) : we.plannedSetReps;
    return {
      ...rest,
      plannedReps: summarizeList(reps.map((r) => ({ reps: r }))),
      plannedSetReps: reps,
    };
  });
  data.workoutSets = data.workoutSets.map((s): WorkoutSet => {
    if (!converted.has(s.workoutExerciseId)) return s;
    const { reps, durationSeconds, weightKg, ...rest } = s;
    if (to === 'time') {
      return {
        ...rest,
        ...(reps !== undefined ? { durationSeconds: repsToSeconds(reps) } : {}),
        ...(exercise.usesLoad && weightKg !== undefined ? { weightKg } : {}),
      };
    }
    return {
      ...rest,
      ...(weightKg !== undefined ? { weightKg } : {}),
      ...(durationSeconds !== undefined ? { reps: durationSeconds } : {}),
    };
  });
}

/** The strongest of several best sets (highest e1RM; ties: heavier). */
function strongestSet(sets: (BestSet | undefined)[]): BestSet | undefined {
  let best: BestSet | undefined;
  for (const s of sets) {
    if (!s) continue;
    if (
      !best ||
      s.e1rmKg > best.e1rmKg ||
      (s.e1rmKg === best.e1rmKg && s.weightKg > best.weightKg)
    ) {
      best = s;
    }
  }
  return best;
}

/** The longest of several best timed sets (ties: heavier). */
function longestTime(sets: (BestTimeSet | undefined)[]): BestTimeSet | undefined {
  let best: BestTimeSet | undefined;
  for (const s of sets) {
    if (!s) continue;
    if (
      !best ||
      s.durationSeconds > best.durationSeconds ||
      (s.durationSeconds === best.durationSeconds && (s.weightKg ?? 0) > (best.weightKg ?? 0))
    ) {
      best = s;
    }
  }
  return best;
}

export const createDomainServices: CreateDomainServices = (repos, options = {}) => {
  const clock = options.now ?? (() => new Date());
  const nowIso = (): string => clock().toISOString();

  const requireWorkout = async (id: ID): Promise<WorkoutDetail> => {
    const w = await repos.workouts.getById(id);
    if (!w) throw new NotFoundError('Workout', id);
    return w;
  };

  const allSets = (w: WorkoutDetail) => w.exercises.flatMap((e) => e.sets);

  // --- Workouts only in the account (V2): their digests stand in for the rows they do not have ---

  /** One session of an exercise inside a digest (a workout only in the account). */
  interface DigestHit {
    workout: Workout;
    digest: WorkoutDigest;
    entry: WorkoutDigestExercise;
  }

  /** The workouts only in the account that have a digest, most recent first. */
  const onlyInAccountWorkouts = async (): Promise<
    { workout: Workout; digest: WorkoutDigest }[]
  > => {
    const store = digestsOf(repos);
    if (!store) return [];
    const digests = await store.all();
    if (digests.size === 0) return [];
    return (await repos.workouts.listFinished()).flatMap((workout) => {
      const digest = workout.onlyInAccount === true ? digests.get(workout.id) : undefined;
      return digest ? [{ workout, digest }] : [];
    });
  };

  /** Digest sessions by exercise, each list most recent first. */
  const digestIndex = async (excludeWorkoutId?: ID): Promise<Map<ID, DigestHit[]>> => {
    const index = new Map<ID, DigestHit[]>();
    for (const { workout, digest } of await onlyInAccountWorkouts()) {
      if (workout.id === excludeWorkoutId) continue;
      for (const entry of digest.exercises) {
        index.set(entry.exerciseId, [
          ...(index.get(entry.exerciseId) ?? []),
          { workout, digest, entry },
        ]);
      }
    }
    return index;
  };

  const digestHistory = async (exerciseId: ID, excludeWorkoutId?: ID): Promise<DigestHit[]> =>
    (await digestIndex(excludeWorkoutId)).get(exerciseId) ?? [];

  /** The best set of a digest session as the single set "Anterior" / "Reciente" can show. */
  const digestSets = (entry: WorkoutDigestExercise): PreviousPerformance['sets'] => {
    if (entry.bestSet) {
      return [{ setIndex: 1, weightKg: entry.bestSet.weightKg, reps: entry.bestSet.reps }];
    }
    if (entry.bestTimeSet) {
      return [
        {
          setIndex: 1,
          durationSeconds: entry.bestTimeSet.durationSeconds,
          ...(entry.bestTimeSet.weightKg !== undefined
            ? { weightKg: entry.bestTimeSet.weightKg }
            : {}),
        },
      ];
    }
    return [];
  };

  /** The bests of a digest session per accessory combination ([] = no accessories). */
  const digestCombinations = (hit: DigestHit): DigestCombination[] =>
    hit.entry.byAccessories?.map((b) => ({ accessoryIds: b.accessoryIds, bests: b })) ?? [
      { accessoryIds: [], bests: hit.entry.bests },
    ];

  /** Only a digest workout that has no digest is a bug; it still must not be edited. */
  /** The offline view of a workout only in the account: everything comes from its digest. */
  const summaryFromDigest = async (detail: WorkoutDetail): Promise<WorkoutSummary> => {
    const digest = await digestsOf(repos)?.get(detail.id);
    if (!digest) throw new WorkoutOnlyInAccountError([detail.id]);
    const workout: Workout = { ...detail };
    delete (workout as Partial<WorkoutDetail>).exercises;
    delete (workout as Partial<WorkoutDetail>).groups;
    const catalog = await exerciseCatalog(digest.exercises.map((e) => e.exerciseId));
    return {
      workout,
      durationSeconds: digest.durationSeconds,
      completedSets: digest.completedSets,
      totalSets: digest.totalSets,
      volumeKg: digest.volumeKg,
      timedSecondsTotal: digest.timedSecondsTotal,
      exerciseCount: digest.exerciseCount,
      exercises: digest.exercises.map((e): WorkoutSummaryExercise => ({
        workoutExerciseId: e.workoutExerciseId,
        exerciseId: e.exerciseId,
        exerciseName: catalog.get(e.exerciseId)?.name ?? '',
        completedSets: e.completedSets,
        totalSets: e.totalSets,
        volumeKg: e.volumeKg,
        skipped: e.skipped,
        ...(e.bestSet ? { bestSet: e.bestSet } : {}),
        ...(e.bestTimeSet ? { bestTimeSet: e.bestTimeSet } : {}),
        durationSecondsTotal: e.durationSecondsTotal,
        ...(e.note !== undefined ? { note: e.note } : {}),
        ...(e.groupLabel !== undefined ? { groupLabel: e.groupLabel } : {}),
      })),
      groups: [],
      personalRecords: [],
      fromDigest: true,
    };
  };

  const requireEditable = async (id: ID): Promise<WorkoutDetail> =>
    assertEditableWorkout(await requireWorkout(id));

  // --- Accessories (v6, design/S9) ---

  /** The accessories an exercise shows (its chips), by accessory `order`. */
  const accessoriesOf = async (exerciseId: ID): Promise<Accessory[]> => {
    const exercise = await repos.exercises.getById(exerciseId);
    if (!exercise) throw new NotFoundError('Exercise', exerciseId);
    const shown = (await repos.accessories.list()).filter((a) => a.isVisible);
    if (exercise.accessoriesChosen) {
      const chosen = new Set(
        (await repos.accessories.getExerciseAccessories(exerciseId)).map((r) => r.accessoryId),
      );
      return shown.filter((a) => chosen.has(a.id));
    }
    return shown
      .filter((a) => a.defaultPatterns.includes(exercise.movementPattern))
      .slice(0, MAX_ACCESSORIES_PER_EXERCISE);
  };

  /**
   * AC-1a start for `count` new sets of an exercise: set N takes the accessories of set N of the
   * last finished accessoriesTracked session (extra sets repeat its last set), kept only if still
   * among the exercise's; with no such session, all the exercise's accessories are on.
   */
  const accessoriesForSets = async (
    exerciseId: ID,
    count: number,
    excludeWorkoutId?: ID,
  ): Promise<ID[][]> => {
    const allowed = (await accessoriesOf(exerciseId)).map((a) => a.id);
    const history = await repos.workouts.getExerciseHistory(exerciseId, { excludeWorkoutId });
    const last = history.find((h) => h.workout.accessoriesTracked === true && h.sets.length > 0);
    return Array.from({ length: count }, (_, i) => {
      if (!last) return [...allowed];
      const source = last.sets[Math.min(i, last.sets.length - 1)];
      return (source?.accessoryIds ?? []).filter((id) => allowed.includes(id));
    });
  };

  /** `sets` with the accessories of each one (nothing added where there are none). */
  const withAccessories = <S extends object>(
    sets: S[],
    accessoryIds: ID[][],
  ): (S & { accessoryIds?: ID[] })[] =>
    sets.map((s, i) => {
      const ids = accessoryIds[i];
      return ids && ids.length > 0 ? { ...s, accessoryIds: ids } : s;
    });

  const startTrackingAccessories = async (workoutId: ID): Promise<WorkoutDetail> => {
    const workout = await requireInProgress(workoutId);
    if (!workout.accessoriesTracked) {
      await repos.workouts.update(workoutId, { accessoriesTracked: true });
    }
    for (const we of workout.exercises) {
      const pending = we.sets.filter((s) => !s.completed && (s.accessoryIds ?? []).length === 0);
      if (pending.length === 0) continue;
      const count = Math.max(...pending.map((s) => s.setIndex)) + 1;
      const planned = await accessoriesForSets(we.exerciseId, count, workoutId);
      for (const set of pending) {
        const ids = planned[set.setIndex] ?? [];
        if (ids.length > 0) await repos.workouts.setSetAccessories(set.id, ids);
      }
    }
    return requireWorkout(workoutId);
  };

  /**
   * Whether the sets about to be added to an in-progress workout carry accessories: when it is
   * tracked, or when the switch is on (then it becomes tracked first, like opening Entrenando).
   */
  const trackingForAdding = async (workout: WorkoutDetail): Promise<boolean> => {
    if (workout.accessoriesTracked) return true;
    if (!(await repos.settings.get()).accessoriesEnabled) return false;
    await startTrackingAccessories(workout.id);
    return true;
  };

  const getPreviousPerformance = async (
    exerciseId: ID,
    opts?: { excludeWorkoutId?: ID },
  ): Promise<PreviousPerformance | null> => {
    const history = await repos.workouts.getExerciseHistory(exerciseId, {
      excludeWorkoutId: opts?.excludeWorkoutId,
    });
    // Most recent finished session that actually has completed sets.
    const fromDigest = (await digestHistory(exerciseId, opts?.excludeWorkoutId)).find(
      (hit) => hit.entry.completedSets > 0,
    );
    for (const entry of history) {
      const done = completedSets(entry.sets);
      if (done.length === 0) continue;
      if (fromDigest && fromDigest.workout.startedAt > entry.workout.startedAt) break;
      return {
        workoutId: entry.workout.id,
        date: entry.workout.startedAt,
        sets: done.map((s) => ({
          setIndex: s.setIndex,
          ...(s.weightKg !== undefined ? { weightKg: s.weightKg } : {}),
          ...(s.reps !== undefined ? { reps: s.reps } : {}),
          ...(s.durationSeconds !== undefined ? { durationSeconds: s.durationSeconds } : {}),
        })),
        // Only this session's note: an older one is never looked up.
        ...(entry.workoutExercise.note !== undefined ? { note: entry.workoutExercise.note } : {}),
      };
    }
    return fromDigest
      ? {
          workoutId: fromDigest.workout.id,
          date: fromDigest.workout.startedAt,
          sets: digestSets(fromDigest.entry),
          ...(fromDigest.entry.note !== undefined ? { note: fromDigest.entry.note } : {}),
          fromDigest: true,
        }
      : null;
  };

  /** Pending sets whose weight is prefilled from the last session of the exercise. */
  const prefilledSets = async (exerciseId: ID, count: number) => {
    const prevSets = (await getPreviousPerformance(exerciseId))?.sets ?? [];
    return Array.from({ length: count }, (_, i) => {
      const match = prevSets.find((s) => s.setIndex === i) ?? prevSets[prevSets.length - 1];
      return match?.weightKg !== undefined ? { weightKg: match.weightKg } : {};
    });
  };

  /**
   * An exercise added in the gym (G1-1): `setCount` sets (default: as many as its last session
   * had, 1 if it is new), each prefilled from that session by position; the reps / seconds of that
   * session become the placeholders (`plannedSetReps` / `plannedSetDurations`).
   */
  const addedExerciseInput = async (
    exercise: Exercise,
    setCount?: number,
    tracking = false,
  ): Promise<NewWorkoutExerciseInput> => {
    const prevSets = (await getPreviousPerformance(exercise.id))?.sets ?? [];
    const count = Math.min(Math.max(setCount ?? prevSets.length, 1), MAX_PLANNED_SETS);
    const previous = Array.from(
      { length: count },
      (_, i) => prevSets[i] ?? prevSets[prevSets.length - 1],
    );
    const weights = previous.map((p) =>
      p?.weightKg !== undefined ? { weightKg: p.weightKg } : {},
    );
    const sets = withAccessories(
      weights,
      tracking ? await accessoriesForSets(exercise.id, count) : [],
    );
    if (exercise.trackingType === 'time') {
      const durations = previous.map((p) => p?.durationSeconds ?? DEFAULT_SET_DURATION_SECONDS);
      return {
        exerciseId: exercise.id,
        plannedSets: count,
        plannedReps: summarizeList(durations.map((d) => ({ reps: '', durationSeconds: d }))),
        plannedSetReps: durations.map(() => ''),
        plannedSetDurations: durations,
        sets,
      };
    }
    const reps = previous.map((p) =>
      p?.reps !== undefined && p.reps >= 1 ? String(p.reps) : '10',
    );
    return {
      exerciseId: exercise.id,
      plannedSets: count,
      plannedReps: summarizeList(reps.map((r) => ({ reps: r }))),
      plannedSetReps: reps,
      sets,
    };
  };

  const requireExercises = async (ids: ID[]): Promise<Exercise[]> => {
    const catalog = await exerciseCatalog(ids);
    return ids.map((id) => {
      const found = catalog.get(id);
      if (!found) throw new NotFoundError('Exercise', id);
      return found;
    });
  };

  const requireInProgress = async (workoutId: ID): Promise<WorkoutDetail> => {
    const workout = await requireEditable(workoutId);
    if (workout.finishedAt !== undefined) throw new ValidationError('the workout is finished');
    return workout;
  };

  const exerciseCatalog = async (ids: ID[]): Promise<Map<ID, Exercise>> =>
    new Map((await repos.exercises.getByIds([...new Set(ids)])).map((e) => [e.id, e]));

  /** Records set in a workout vs. everything that started before it (the summary's rule). */
  const personalRecordsOf = async (
    detail: WorkoutDetail,
    catalog: Map<ID, Exercise>,
  ): Promise<PersonalRecord[]> => {
    const personalRecords: PersonalRecord[] = [];
    const exerciseIds = [...new Set(detail.exercises.map((e) => e.exerciseId))];
    for (const exerciseId of exerciseIds) {
      const current = detail.exercises
        .filter((e) => e.exerciseId === exerciseId)
        .flatMap((e) => e.sets);
      const history = await repos.workouts.getExerciseHistory(exerciseId, {
        excludeWorkoutId: detail.id,
        includeInProgress: true,
      });
      const previous = history
        .filter((h) => h.workout.startedAt < detail.startedAt)
        .flatMap((h) => completedSets(h.sets));
      const digestPrevious = (await digestHistory(exerciseId, detail.id)).filter(
        (h) => h.workout.startedAt < detail.startedAt && h.entry.completedSets > 0,
      );
      if (previous.length === 0 && digestPrevious.length === 0) continue;
      const exercise = catalog.get(exerciseId);
      const exerciseName = exercise?.name ?? '';
      const timed = exercise?.trackingType === 'time';
      const usesLoad = exercise?.usesLoad === true;
      if (timed) {
        const result = timeRecordOf(
          current,
          previous,
          usesLoad,
          digestPrevious.flatMap((h) => h.entry.bests.timedFront),
        );
        if (result) {
          personalRecords.push({
            exerciseId,
            exerciseName,
            type: 'time',
            valueKg: result.record.weightKg ?? 0,
            durationSeconds: result.record.durationSeconds,
            previousTime: result.previous,
          });
        }
      } else {
        const checks = [
          {
            type: 'weight' as const,
            now: maxWeightOf(current),
            before: Math.max(
              maxWeightOf(previous),
              ...digestPrevious.map((h) => h.entry.bests.maxWeightKg),
            ),
          },
          {
            type: 'e1rm' as const,
            now: maxE1rmOf(current),
            before: Math.max(
              maxE1rmOf(previous),
              ...digestPrevious.map((h) => h.entry.bests.maxE1rmKg),
            ),
          },
        ];
        for (const c of checks) {
          if (c.now > c.before) {
            personalRecords.push({
              exerciseId,
              exerciseName,
              type: c.type,
              valueKg: c.now,
              previousKg: c.before,
            });
          }
        }
      }
      // AC-4b: besides the absolute record, one per combination of accessories.
      if (detail.accessoriesTracked) {
        personalRecords.push(
          ...combinationRecords({
            exerciseId,
            exerciseName,
            timed,
            usesLoad,
            current,
            previous,
            previousDigest: digestPrevious.flatMap(digestCombinations),
          }),
        );
      }
    }
    return personalRecords;
  };

  const getPlanChanges = async (workoutId: ID): Promise<PlanChanges> => {
    const workout = await requireWorkout(workoutId);
    const snapshot = workout.planSnapshot;
    if (workout.kind !== 'routine' || !snapshot) return { status: 'none', items: [] };
    const dayName = workout.name;
    if (workout.planChangeDecision) {
      return { status: 'decided', dayName, items: [], decision: workout.planChangeDecision };
    }
    const diff = diffPlan(workout, snapshot, workout.planGroupsSnapshot);
    if (!hasChanges(diff)) return { status: 'none', dayName, items: [] };
    const day = workout.dayId ? await repos.routines.getDay(workout.dayId) : null;
    if (!dayMatchesSnapshot(day, snapshot, workout.planGroupsSnapshot)) {
      return { status: 'routineChanged', dayName, items: [] };
    }
    const catalog = await exerciseCatalog([
      ...workout.exercises.map((e) => e.exerciseId),
      ...snapshot.map((i) => i.exerciseId),
    ]);
    return {
      status: 'changed',
      dayName,
      items: planChangeItems(diff, (id) => catalog.get(id)?.name ?? ''),
    };
  };

  /**
   * Leaves the day's groups as the workout ended (S8 §3, SS-5a), after its exercises were added,
   * removed and resized. A group whose members changed is ungrouped and regrouped under the same
   * id (restore), so the plan keeps a stable id; the final reorder then puts it all in place.
   */
  const reconcileGroups = async (
    dayId: ID,
    groups: GroupPlanDiff,
    newIdOf: Map<ID, ID | undefined>,
  ): Promise<void> => {
    const targets = groups.targets
      .map((t) => ({
        plannedGroupId: t.plannedGroupId,
        rests: t.rests,
        ids: t.members.flatMap(
          (m) => m.plannedExerciseId ?? newIdOf.get(m.workoutExerciseId) ?? [],
        ),
      }))
      .filter((t) => t.ids.length >= 2);
    const key = (ids: ID[]): string => [...ids].sort().join('|');
    const membersOf = (day: RoutineDayDetail, groupId: ID): ID[] =>
      day.exercises.filter((p) => p.groupId === groupId).map((p) => p.id);

    // 1. Ungroup every group that disappeared or whose members changed.
    const before = await repos.routines.getDay(dayId);
    if (!before) throw new NotFoundError('RoutineDay', dayId);
    for (const group of before.groups) {
      const target = targets.find((t) => t.plannedGroupId === group.id);
      if (!target || key(target.ids) !== key(membersOf(before, group.id))) {
        await repos.routines.deletePlannedGroup(group.id);
      }
    }
    // 2. Regroup (or create) the targets, and set their rests.
    const after = await repos.routines.getDay(dayId);
    if (!after) throw new NotFoundError('RoutineDay', dayId);
    for (const target of targets) {
      const same = after.groups.find((g) => g.id === target.plannedGroupId);
      if (same) {
        if (!sameGroupRests(same, target.rests)) {
          await repos.routines.updatePlannedGroup(same.id, target.rests);
        }
        continue;
      }
      let id: ID | undefined;
      if (target.plannedGroupId !== undefined) {
        try {
          id = (await repos.routines.restorePlannedGroup(target.plannedGroupId, target.ids)).id;
        } catch (error) {
          if (!(error instanceof NotFoundError)) throw error;
        }
      }
      if (id === undefined) {
        id = (await repos.routines.createPlannedGroup(dayId, target.ids, target.rests)).id;
      } else {
        await repos.routines.updatePlannedGroup(id, target.rests);
      }
    }
  };

  const workoutEnd = (w: { startedAt: string; finishedAt?: string }): string =>
    w.finishedAt ?? nowIso();

  return {
    async startWorkoutFromDay(dayId) {
      const day = await repos.routines.getDay(dayId);
      if (!day) throw new NotFoundError('RoutineDay', dayId);
      if (await repos.workouts.getInProgress()) {
        throw new ValidationError('another workout is already in progress');
      }
      const exercises: NewWorkoutExerciseInput[] = [];
      const tracking = (await repos.settings.get()).accessoriesEnabled;
      const catalog = await exerciseCatalog(day.exercises.map((p) => p.exerciseId));
      const groups: NewWorkoutGroupInput[] = day.groups.map((g) => ({
        plannedGroupId: g.id,
        restBetweenExercisesSeconds: g.restBetweenExercisesSeconds,
        restBetweenRoundsSeconds: g.restBetweenRoundsSeconds,
      }));
      for (const planned of day.exercises) {
        const groupIndex = day.groups.findIndex((g) => g.id === planned.groupId);
        const plannedSetReps = planned.plannedSets.map((set) => set.reps);
        const timed = catalog.get(planned.exerciseId)?.trackingType === 'time';
        exercises.push({
          exerciseId: planned.exerciseId,
          plannedExerciseId: planned.id,
          ...(groupIndex >= 0 ? { groupIndex } : {}),
          plannedSets: plannedSetReps.length,
          plannedReps: summarizePlannedSets(planned),
          plannedSetReps,
          ...(timed
            ? {
                plannedSetDurations: planned.plannedSets.map(
                  (set) => set.durationSeconds ?? DEFAULT_SET_DURATION_SECONDS,
                ),
              }
            : {}),
          restSeconds: planned.restSeconds,
          sets: withAccessories(
            await prefilledSets(planned.exerciseId, plannedSetReps.length),
            tracking ? await accessoriesForSets(planned.exerciseId, plannedSetReps.length) : [],
          ),
        });
      }
      return repos.workouts.create({
        kind: 'routine',
        routineId: day.routineId,
        dayId: day.id,
        name: day.name,
        planSnapshot: day.exercises.map((p) => ({
          plannedExerciseId: p.id,
          exerciseId: p.exerciseId,
          order: p.order,
          sets: p.plannedSets.length,
        })),
        planGroupsSnapshot: day.groups.map((g) => ({
          plannedGroupId: g.id,
          memberIds: day.exercises.filter((p) => p.groupId === g.id).map((p) => p.id),
          restBetweenExercisesSeconds: g.restBetweenExercisesSeconds,
          restBetweenRoundsSeconds: g.restBetweenRoundsSeconds,
        })),
        groups,
        startedAt: nowIso(),
        ...(tracking ? { accessoriesTracked: true } : {}),
        exercises,
      });
    },

    async startFreeWorkout() {
      if (await repos.workouts.getInProgress()) {
        throw new ValidationError('another workout is already in progress');
      }
      return repos.workouts.create({
        kind: 'free',
        name: FREE_WORKOUT_DEFAULT_NAME,
        startedAt: nowIso(),
        ...((await repos.settings.get()).accessoriesEnabled ? { accessoriesTracked: true } : {}),
        exercises: [],
      });
    },

    async addExercisesToWorkout(workoutId, exerciseIds, options) {
      const workout = await requireInProgress(workoutId);
      const tracking = await trackingForAdding(workout);
      const inputs: NewWorkoutExerciseInput[] = [];
      for (const exercise of await requireExercises(exerciseIds)) {
        inputs.push(await addedExerciseInput(exercise, undefined, tracking));
      }
      await repos.workouts.addWorkoutExercises(workoutId, inputs, options);
      return requireWorkout(workoutId);
    },

    async getRecentExercises(limit) {
      const count = Math.floor(limit);
      if (!(count > 0)) return [];
      const found: RecentExercise[] = [];
      const digests = await digestIndex();
      for (const exercise of await repos.exercises.list()) {
        const [last] = await repos.workouts.getExerciseHistory(exercise.id, {
          limit: 1,
          includeInProgress: true,
        });
        const [hit] = digests.get(exercise.id) ?? [];
        if (hit && (!last || hit.workout.startedAt > last.workout.startedAt)) {
          found.push({
            exercise,
            lastDate: hit.workout.startedAt,
            lastSets: digestSets(hit.entry),
          });
          continue;
        }
        if (!last) continue;
        const done = completedSets(last.sets);
        found.push({
          exercise,
          lastDate: last.workout.startedAt,
          lastSets: done.map((s) => ({
            setIndex: s.setIndex,
            ...(s.weightKg !== undefined ? { weightKg: s.weightKg } : {}),
            ...(s.reps !== undefined ? { reps: s.reps } : {}),
            ...(s.durationSeconds !== undefined ? { durationSeconds: s.durationSeconds } : {}),
          })),
        });
      }
      // Newest first; the exercises come sorted by name, and the sort is stable for equal dates.
      return found
        .sort((a, b) => (a.lastDate < b.lastDate ? 1 : a.lastDate > b.lastDate ? -1 : 0))
        .slice(0, count);
    },

    async getRepeatableFreeWorkouts(limit) {
      const count = Math.floor(limit);
      if (!(count > 0)) return [];
      const catalog = new Map<ID, Exercise>();
      const result: RepeatableFreeWorkout[] = [];
      const pageSize = 20;
      for (let offset = 0; result.length < count; offset += pageSize) {
        const page = await repos.workouts.listFinished({ limit: pageSize, offset });
        for (const workout of page) {
          if (workout.kind !== 'free' || workout.onlyInAccount === true || result.length >= count) {
            continue;
          }
          const detail = await requireWorkout(workout.id);
          const items = detail.exercises.filter((e) => !e.skipped && e.sets.length > 0);
          if (items.length === 0) continue;
          for (const e of await repos.exercises.getByIds(items.map((i) => i.exerciseId))) {
            catalog.set(e.id, e);
          }
          result.push({
            workout,
            exercises: items.map((e) => ({
              exerciseId: e.exerciseId,
              exerciseName: catalog.get(e.exerciseId)?.name ?? '',
              sets: e.sets.length,
            })),
          });
        }
        if (page.length < pageSize) break;
      }
      return result;
    },

    async repeatFreeWorkout(workoutId, sourceWorkoutId) {
      const target = await requireInProgress(workoutId);
      if (target.exercises.length > 0) {
        throw new ValidationError('the workout already has exercises');
      }
      const tracking = await trackingForAdding(target);
      const source = await requireEditable(sourceWorkoutId);
      const items = source.exercises.filter((e) => !e.skipped && e.sets.length > 0);
      const catalog = await requireExercises(items.map((i) => i.exerciseId));
      const inputs: NewWorkoutExerciseInput[] = [];
      for (const [i, item] of items.entries()) {
        const exercise = catalog[i];
        if (exercise) inputs.push(await addedExerciseInput(exercise, item.sets.length, tracking));
      }
      await repos.workouts.addWorkoutExercises(workoutId, inputs);
      return requireWorkout(workoutId);
    },

    async countCompletedSets(exerciseId) {
      const history = await repos.workouts.getExerciseHistory(exerciseId, {
        includeInProgress: true,
      });
      const fromDigests = (await digestHistory(exerciseId)).reduce(
        (sum, h) => sum + h.entry.completedSets,
        0,
      );
      return history.reduce((sum, h) => sum + completedSets(h.sets).length, fromDigests);
    },

    async changeTrackingType(exerciseId, change) {
      // Converting rewrites the sets of every workout with the exercise: the ones only in the
      // account have to be downloaded first.
      const blocking = (await digestHistory(exerciseId)).map((h) => h.workout.id);
      if (blocking.length > 0) throw new WorkoutOnlyInAccountError([...new Set(blocking)]);
      // The catalog cannot be edited through ExerciseRepo, and history has to change together
      // with the exercise, so the whole thing is one snapshot -> edit -> restore (atomic).
      const snapshot = await repos.backup.snapshot();
      const current = snapshot.exercises.find((e) => e.id === exerciseId);
      if (!current) throw new NotFoundError('Exercise', exerciseId);
      assertExerciseWritable(current);
      const converts = change.trackingType !== current.trackingType;
      const fields = trackingFields(
        change.trackingType,
        change.usesLoad ?? (converts ? undefined : current.usesLoad),
      );
      if (!converts && fields.usesLoad === current.usesLoad) return current;
      const next: Exercise = { ...current, updatedAt: nowIso() };
      delete next.usesLoad;
      Object.assign(next, fields);
      const data: DataSnapshot = {
        ...snapshot,
        exercises: snapshot.exercises.map((e) => (e.id === exerciseId ? next : e)),
      };
      if (converts) convertHistory(data, next);
      await repos.backup.restore(data);
      return next;
    },

    async getSuggestedNextDay() {
      const routine = await repos.routines.getActive();
      if (!routine || routine.days.length === 0) return null;
      const last = await repos.workouts.getLastFinishedForRoutine(routine.id);
      const lastIndex = last?.dayId ? routine.days.findIndex((d) => d.id === last.dayId) : -1;
      const day = routine.days[lastIndex === -1 ? 0 : (lastIndex + 1) % routine.days.length];
      if (!day) return null;
      const found = await repos.exercises.getByIds(day.exercises.map((p) => p.exerciseId));
      const byId = new Map<ID, Exercise>(found.map((e) => [e.id, e]));
      const exercises = day.exercises.flatMap((p) => {
        const e = byId.get(p.exerciseId);
        return e ? [e] : [];
      });
      const { id, name, isActive, archived, createdAt, updatedAt, ownerId, createdBy } = routine;
      return {
        routine: { id, name, isActive, archived, createdAt, updatedAt, ownerId, createdBy },
        day,
        exercises,
      };
    },

    getPreviousPerformance,

    async completeSet(setId, values) {
      return repos.workouts.updateSet(setId, {
        ...(values.weightKg !== undefined ? { weightKg: values.weightKg } : {}),
        ...(values.reps !== undefined ? { reps: values.reps } : {}),
        ...(values.durationSeconds !== undefined
          ? { durationSeconds: values.durationSeconds }
          : {}),
        completed: true,
        completedAt: nowIso(),
      });
    },

    async uncompleteSet(setId) {
      return repos.workouts.updateSet(setId, { completed: false, completedAt: null });
    },

    getExerciseAccessories: accessoriesOf,

    startTrackingAccessories,

    async setSetAccessory(setId, accessoryId, on) {
      const open = await repos.workouts.getInProgress();
      const workout = open ? await requireWorkout(open.id) : undefined;
      const exercise = workout?.exercises.find((e) => e.sets.some((s) => s.id === setId));
      const target = exercise?.sets.find((s) => s.id === setId);
      if (!workout || !exercise || !target) throw new NotFoundError('WorkoutSet', setId);
      const accessories = await repos.accessories.list({ includeDeleted: true });
      if (!accessories.some((a) => a.id === accessoryId)) {
        throw new NotFoundError('Accessory', accessoryId);
      }
      const orderOf = (id: ID): number => accessories.find((a) => a.id === id)?.order ?? 0;
      // AC-1a: the touched set (any state) and the pending ones after it; done sets stay.
      const affected = exercise.sets.filter(
        (s) => s.id === setId || (!s.completed && s.setIndex > target.setIndex),
      );
      for (const set of affected) {
        const current = set.accessoryIds ?? [];
        if (current.includes(accessoryId) === on) continue;
        const next = on ? [...current, accessoryId] : current.filter((id) => id !== accessoryId);
        await repos.workouts.setSetAccessories(set.id, sortAccessoryIds(next, orderOf));
      }
      const fresh = await requireWorkout(workout.id);
      return fresh.exercises.find((e) => e.id === exercise.id)?.sets ?? [];
    },

    async getAccessoryFilters(exerciseId) {
      const done = (await repos.workouts.getExerciseHistory(exerciseId)).flatMap((h) =>
        completedSets(h.sets),
      );
      const used = new Set(done.flatMap((s) => s.accessoryIds ?? []));
      return (await repos.accessories.list({ includeDeleted: true })).filter(
        (a) => used.has(a.id) && done.some((s) => !(s.accessoryIds ?? []).includes(a.id)),
      );
    },

    async finishWorkout(workoutId, opts) {
      const workout = await requireEditable(workoutId);
      const autoName =
        workout.kind === 'free' && workout.name === FREE_WORKOUT_DEFAULT_NAME
          ? freeWorkoutName(
              workout,
              await exerciseCatalog(workout.exercises.map((e) => e.exerciseId)),
            )
          : undefined;
      return repos.workouts.update(workoutId, {
        finishedAt: nowIso(),
        ...(opts?.notes !== undefined ? { notes: opts.notes } : {}),
        ...(autoName !== undefined ? { name: autoName } : {}),
      });
    },

    getPlanChanges,

    async applyPlanChanges(workoutId) {
      await requireEditable(workoutId);
      const changes = await getPlanChanges(workoutId);
      if (changes.status !== 'changed') {
        throw new ValidationError(`the plan has nothing to apply (${changes.status})`);
      }
      const workout = await requireWorkout(workoutId);
      const day = workout.dayId ? await repos.routines.getDay(workout.dayId) : null;
      if (!day) throw new NotFoundError('RoutineDay', workout.dayId ?? '');
      const diff = diffPlan(workout, workout.planSnapshot ?? [], workout.planGroupsSnapshot);
      const plannedById = new Map(day.exercises.map((p) => [p.id, p]));

      // Not one transaction: services only see the repositories (see DECISIONS). The day keeps
      // a valid shape after each step.
      for (const change of diff.setsChanged) {
        const planned = plannedById.get(change.plannedExerciseId);
        if (!planned) continue;
        // "same": every set has the same reps, so copying the last one is copying them all.
        // "perSet": new sets copy the last one and the removed ones come off the end.
        const sets = planned.plannedSets;
        const plannedSets: PlannedSet[] = Array.from(
          { length: Math.min(change.to, MAX_PLANNED_SETS) },
          (_, i) => ({ ...(sets[i] ?? sets[sets.length - 1] ?? { reps: '10' }) }),
        );
        await repos.routines.updatePlannedExercise(planned.id, { plannedSets });
      }
      const created = await repos.routines.addPlannedExercises(
        day.id,
        diff.added.map((a) => ({
          exerciseId: a.exerciseId,
          repsMode: 'same' as const,
          plannedSets: Array.from({ length: Math.min(a.sets, MAX_PLANNED_SETS) }, (): PlannedSet =>
            a.durationSeconds !== undefined
              ? { reps: '', durationSeconds: a.durationSeconds }
              : { reps: a.reps },
          ),
        })),
      );
      for (const removed of diff.removed) {
        await repos.routines.deletePlannedExercise(removed.plannedExerciseId);
      }
      const newIdOf = new Map(diff.added.map((a, i) => [a.workoutExerciseId, created[i]?.id]));
      await reconcileGroups(day.id, diff.groups, newIdOf);
      await repos.routines.reorderPlannedExercises(
        day.id,
        diff.finalOrder.flatMap((f) => {
          const id = f.plannedExerciseId ?? newIdOf.get(f.workoutExerciseId);
          return id === undefined ? [] : [id];
        }),
      );
      await repos.workouts.update(workoutId, { planChangeDecision: 'applied' });
    },

    async keepPlan(workoutId) {
      await requireEditable(workoutId);
      await repos.workouts.update(workoutId, { planChangeDecision: 'kept' });
    },

    async getDeletionImpact(workoutId) {
      const detail = await requireWorkout(workoutId);
      const catalog = await exerciseCatalog(detail.exercises.map((e) => e.exerciseId));
      const records = await personalRecordsOf(detail, catalog);
      const impact: DeletionImpactRecord[] = [];
      // Only absolute records: a combination record is not "the" record the workout holds.
      for (const exerciseId of new Set(
        records.filter((r) => r.accessoryIds === undefined).map((r) => r.exerciseId),
      )) {
        const history = await repos.workouts.getExerciseHistory(exerciseId, {
          excludeWorkoutId: workoutId,
        });
        const earlier = history.filter((h) => h.workout.startedAt < detail.startedAt);
        const digestEarlier = (await digestHistory(exerciseId, workoutId)).filter(
          (h) => h.workout.startedAt < detail.startedAt,
        );
        const exercise = catalog.get(exerciseId);
        const exerciseName = exercise?.name ?? '';
        if (exercise?.trackingType === 'time') {
          const previousTime = longestTime([
            bestTimeSetOf(
              earlier.flatMap((h) => h.sets),
              exercise.usesLoad === true,
            ),
            ...digestEarlier.map((h) => h.entry.bestTimeSet),
          ]);
          impact.push({ exerciseId, exerciseName, ...(previousTime ? { previousTime } : {}) });
          continue;
        }
        const previous = strongestSet([
          bestSetOf(earlier.flatMap((h) => h.sets)),
          ...digestEarlier.map((h) => h.entry.bestSet),
        ]);
        impact.push({ exerciseId, exerciseName, ...(previous ? { previous } : {}) });
      }
      return impact;
    },

    async getWorkoutSummary(workoutId): Promise<WorkoutSummary> {
      const detail = await requireWorkout(workoutId);
      if (detail.onlyInAccount === true) return summaryFromDigest(detail);
      const { exercises: workoutExercises, groups: workoutGroups, ...workout } = detail;
      const sets = allSets(detail);
      const catalog = await exerciseCatalog(workoutExercises.map((e) => e.exerciseId));

      const labels = groupLabels(workoutExercises, workoutGroups);
      const labelOf = new Map(labels.flatMap((l) => Object.entries(l.memberLabels)));
      const exercises: WorkoutSummaryExercise[] = workoutExercises.map((we) => {
        const bestSet = bestSetOf(we.sets);
        const bestTimeSet = bestTimeSetOf(we.sets, catalog.get(we.exerciseId)?.usesLoad === true);
        return {
          workoutExerciseId: we.id,
          exerciseId: we.exerciseId,
          exerciseName: catalog.get(we.exerciseId)?.name ?? '',
          completedSets: completedSets(we.sets).length,
          totalSets: we.sets.length,
          volumeKg: volumeOf(we.sets),
          skipped: we.skipped,
          ...(bestSet ? { bestSet } : {}),
          ...(bestTimeSet ? { bestTimeSet } : {}),
          ...(workout.accessoriesTracked && (bestSet || bestTimeSet)
            ? {
                bestSetAccessoryIds: [
                  ...(setBehind(we.sets, bestSet ?? bestTimeSet ?? {})?.accessoryIds ?? []),
                ],
              }
            : {}),
          durationSecondsTotal: timedSecondsOf(we.sets),
          ...(we.note !== undefined ? { note: we.note } : {}),
          ...(we.groupId !== undefined
            ? { groupId: we.groupId, groupLabel: labelOf.get(we.id) ?? '' }
            : {}),
        };
      });
      const summaryGroups: WorkoutSummaryGroup[] = labels.map((l) => ({
        groupId: l.groupId,
        letter: l.letter,
        kind: l.kind,
        roundsDone: Math.max(
          0,
          ...workoutExercises
            .filter((we) => we.groupId === l.groupId)
            .map((we) => completedSets(we.sets).length),
        ),
        workoutExerciseIds: l.memberIds,
      }));

      const personalRecords = await personalRecordsOf(detail, catalog);

      return {
        workout,
        durationSeconds: durationSeconds(workout.startedAt, workoutEnd(workout)),
        completedSets: completedSets(sets).length,
        totalSets: sets.length,
        volumeKg: volumeOf(sets),
        timedSecondsTotal: timedSecondsOf(sets),
        exerciseCount: exercises.filter((e) => e.completedSets > 0).length,
        exercises,
        groups: summaryGroups,
        personalRecords,
      };
    },

    async getRecentWorkouts(limit) {
      if (!(limit > 0)) return [];
      const finished = await repos.workouts.listFinished({ limit: Math.floor(limit) });
      const items: WorkoutListItem[] = [];
      const digests = digestsOf(repos);
      for (const w of finished) {
        if (w.onlyInAccount === true) {
          const digest = await digests?.get(w.id);
          items.push({
            workout: w,
            durationSeconds: digest?.durationSeconds ?? durationSeconds(w.startedAt, workoutEnd(w)),
            volumeKg: digest?.volumeKg ?? 0,
            completedSets: digest?.completedSets ?? 0,
          });
          continue;
        }
        const detail = await requireWorkout(w.id);
        const sets = allSets(detail);
        items.push({
          workout: w,
          durationSeconds: durationSeconds(w.startedAt, workoutEnd(w)),
          volumeKg: volumeOf(sets),
          completedSets: completedSets(sets).length,
        });
      }
      return items;
    },

    async getExerciseProgress(exerciseId, options) {
      const history = await repos.workouts.getExerciseHistory(exerciseId);
      const usesLoad = (await repos.exercises.getById(exerciseId))?.usesLoad === true;
      const filter = options?.filter;
      const points: ExerciseProgressPoint[] = [];
      // Sessions only in the account join by date; the digest has no per-set data, so an
      // accessory filter leaves them out.
      const digestPoints: (ExerciseProgressPoint & { startedAt: string })[] = filter
        ? []
        : (await digestHistory(exerciseId))
            .filter((h) => h.entry.completedSets > 0)
            .map((h) => ({
              workoutId: h.workout.id,
              date: h.workout.startedAt,
              startedAt: h.workout.startedAt,
              bestWeightKg: h.entry.bests.maxWeightKg,
              bestE1rmKg: h.entry.bests.maxE1rmKg,
              volumeKg: h.entry.volumeKg,
              ...(h.entry.bestTimeSet ? { bestTimeSet: h.entry.bestTimeSet } : {}),
              sets: [],
              ...(h.entry.note !== undefined ? { note: h.entry.note } : {}),
              fromDigest: true as const,
            }));
      for (const entry of [...history].reverse()) {
        // AC-4b: "Con X" / "Sin X" keeps only the matching sets; sessions left empty are dropped.
        const done = completedSets(entry.sets).filter(
          (s) => !filter || (s.accessoryIds ?? []).includes(filter.accessoryId) === filter.with,
        );
        if (done.length === 0) continue;
        const bestTimeSet = bestTimeSetOf(done, usesLoad);
        points.push({
          workoutId: entry.workout.id,
          date: entry.workout.startedAt,
          bestWeightKg: maxWeightOf(done),
          bestE1rmKg: maxE1rmOf(done),
          volumeKg: volumeOf(done),
          ...(bestTimeSet ? { bestTimeSet } : {}),
          sets: done,
          ...(entry.workoutExercise.note !== undefined ? { note: entry.workoutExercise.note } : {}),
        });
      }
      if (digestPoints.length === 0) return points;
      return [...points, ...digestPoints.map(({ startedAt: _startedAt, ...point }) => point)].sort(
        (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0),
      );
    },

    async getWeeklyStats(weeks) {
      const count = Math.floor(weeks);
      if (!(count > 0)) return [];
      const current = weekStartOf(clock());
      const starts: Date[] = [];
      for (let i = count - 1; i >= 0; i--) {
        const d = new Date(current);
        d.setDate(d.getDate() - 7 * i);
        starts.push(d);
      }
      const stats = new Map<number, WeeklyStat>(
        starts.map((d) => [d.getTime(), { weekStart: d.toISOString(), workouts: 0, volumeKg: 0 }]),
      );
      const oldest = starts[0];
      if (!oldest) return [];
      const finished = await repos.workouts.listFinished({ since: oldest.toISOString() });
      for (const w of finished) {
        const stat = stats.get(weekStartOf(new Date(w.startedAt)).getTime());
        if (!stat) continue;
        stat.workouts += 1;
        stat.volumeKg +=
          w.onlyInAccount === true
            ? ((await digestsOf(repos)?.get(w.id))?.volumeKg ?? 0)
            : volumeOf(allSets(await requireWorkout(w.id)));
      }
      return starts.flatMap((d) => {
        const s = stats.get(d.getTime());
        return s ? [s] : [];
      });
    },

    async exportAllData(opts) {
      return buildExportPayload(
        withoutDeletedWorkouts(await repos.backup.snapshot()),
        nowIso(),
        opts?.appVersion,
      );
    },

    async importAllData(payload) {
      const { snapshot, skipped } = parseImportPayload(payload, { seedCreatedAt: nowIso() });
      // The swipe hints are per-device UI state: an import never shows them again.
      snapshot.settings.hintsSeen = (await repos.settings.get()).hintsSeen;
      await repos.backup.restore(snapshot);
      return importResultOf(snapshot, skipped);
    },
  };
};
