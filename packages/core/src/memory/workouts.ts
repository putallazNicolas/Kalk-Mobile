import {
  LOCAL_USER_ID,
  NotFoundError,
  type ExerciseHistoryEntry,
  type ID,
  ValidationError,
  type Workout,
  type WorkoutDetail,
  type WorkoutExercise,
  type WorkoutExerciseDetail,
  type WorkoutGroup,
  type WorkoutRepo,
  type WorkoutSet,
} from '../contracts';
import {
  applyPatch,
  assertDurationSeconds,
  assertNonNegativeInt,
  assertNonNegativeNumber,
  assertPositiveInt,
  assertReorderKeepsGroups,
  assertSameIds,
  assertWorkoutExerciseInput,
  assertWorkoutName,
  buildWorkoutExercise,
  cloneWorkout,
  cloneWorkoutExercise,
  buildWorkoutGroups,
  compact,
  createGroupOps,
  insertionPointOutsideGroups,
  withTodayNote,
  resolveGroups,
  sortAccessoryIds,
  assertEditableWorkout,
} from '../rules';
import { newId } from '../utils';
import { accessoryLinkKey, type MemoryContext } from './state';

export function createWorkoutRepo({ state, now }: MemoryContext): WorkoutRepo {
  /** Live (not soft-deleted) workouts only: a tombstone is invisible to everything but restore. */
  const getWorkout = (id: ID): Workout => {
    const found = state.workouts.get(id);
    if (!found || found.deletedAt !== undefined) throw new NotFoundError('Workout', id);
    return found;
  };
  const live = (): Workout[] => [...state.workouts.values()].filter((w) => !w.deletedAt);
  const getWorkoutExercise = (id: ID): WorkoutExercise => {
    const found = state.workoutExercises.get(id);
    if (!found) throw new NotFoundError('WorkoutExercise', id);
    return found;
  };
  const getSet = (id: ID): WorkoutSet => {
    const found = state.workoutSets.get(id);
    if (!found) throw new NotFoundError('WorkoutSet', id);
    return found;
  };

  const exercisesOf = (workoutId: ID): WorkoutExercise[] =>
    [...state.workoutExercises.values()]
      .filter((e) => e.workoutId === workoutId)
      .sort((a, b) => a.order - b.order);

  /** Accessory ids of a set in accessory `order` (never stored on the set row itself). */
  const accessoryIdsOf = (setId: ID): ID[] =>
    sortAccessoryIds(
      [...state.workoutSetAccessories.values()]
        .filter((r) => r.workoutSetId === setId)
        .map((r) => r.accessoryId),
      (id) => state.accessories.get(id)?.order ?? Number.MAX_SAFE_INTEGER,
    );
  /** A copy of the stored set with its `accessoryIds` (only when it has any). */
  const readSet = (s: WorkoutSet): WorkoutSet => {
    const accessoryIds = accessoryIdsOf(s.id);
    return accessoryIds.length > 0 ? { ...s, accessoryIds } : { ...s };
  };
  const unlinkSet = (setId: ID): void => {
    for (const [key, row] of state.workoutSetAccessories) {
      if (row.workoutSetId === setId) state.workoutSetAccessories.delete(key);
    }
  };
  /** Replaces the set's rows; unknown or soft-deleted accessories are dropped. */
  const linkSet = (setId: ID, accessoryIds: ID[] | undefined): void => {
    unlinkSet(setId);
    const createdAt = now();
    for (const accessoryId of new Set(accessoryIds)) {
      const accessory = state.accessories.get(accessoryId);
      if (!accessory || accessory.deletedAt !== undefined) continue;
      state.workoutSetAccessories.set(accessoryLinkKey(setId, accessoryId), {
        workoutSetId: setId,
        accessoryId,
        createdAt,
      });
    }
  };

  const setsOf = (workoutExerciseId: ID): WorkoutSet[] =>
    [...state.workoutSets.values()]
      .filter((s) => s.workoutExerciseId === workoutExerciseId)
      .sort((a, b) => a.setIndex - b.setIndex);

  const exerciseDetail = (e: WorkoutExercise): WorkoutExerciseDetail => ({
    ...cloneWorkoutExercise(e),
    sets: setsOf(e.id).map(readSet),
  });

  const groupsOf = (workoutId: ID): WorkoutGroup[] =>
    [...state.workoutGroups.values()].filter((g) => g.workoutId === workoutId);

  /** The workout's exercises and live groups as they are read (see `resolveGroups`). */
  const detail = (workout: Workout): WorkoutDetail => {
    const view = resolveGroups(exercisesOf(workout.id), groupsOf(workout.id));
    return {
      ...cloneWorkout(workout),
      exercises: view.items.map(exerciseDetail),
      groups: view.groups.map((g) => ({ ...g })),
    };
  };

  const groupOps = createGroupOps<WorkoutExercise, WorkoutGroup>(
    {
      assertParent: async (workoutId) => {
        assertEditableWorkout(getWorkout(workoutId));
      },
      getItem: async (id) => getWorkoutExercise(id),
      parentOfItem: (e) => e.workoutId,
      getGroup: async (id) => {
        const found = state.workoutGroups.get(id);
        if (!found) throw new NotFoundError('WorkoutGroup', id);
        return { ...found };
      },
      parentOfGroup: (g) => g.workoutId,
      itemsOf: async (workoutId) => exercisesOf(workoutId),
      groupsOf: async (workoutId) => groupsOf(workoutId),
      newGroup: (workoutId, rests, at) => ({
        id: newId(),
        workoutId,
        ...rests,
        createdAt: at,
        updatedAt: at,
      }),
      insertGroup: async (g) => {
        state.workoutGroups.set(g.id, { ...g });
      },
      saveGroup: async (g) => {
        state.workoutGroups.set(g.id, { ...g });
      },
      writeLayout: async (_workoutId, layout) => {
        layout.forEach((entry, order) => {
          const exercise = getWorkoutExercise(entry.id);
          exercise.order = order;
          if (entry.groupId === undefined) delete exercise.groupId;
          else exercise.groupId = entry.groupId;
        });
      },
      touch: async () => {},
      transaction: (fn) => fn(),
      now,
    },
    'WorkoutGroup',
    'workout',
  );

  const renumber = (workoutId: ID): void => {
    exercisesOf(workoutId).forEach((e, i) => {
      e.order = i;
    });
  };

  const assertExercisesExist = (inputs: { exerciseId: ID }[]): void => {
    for (const e of inputs) {
      if (!state.exercises.has(e.exerciseId)) throw new NotFoundError('Exercise', e.exerciseId);
    }
  };

  /** Most recent first; ties resolved by creation order (later wins). */
  const byStartedDesc = (workouts: Workout[]): Workout[] =>
    workouts
      .reverse()
      .sort((a, b) => (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0));

  const finished = (): Workout[] => byStartedDesc(live().filter((w) => w.finishedAt !== undefined));

  return {
    async create(input) {
      if (input.routineId !== undefined && !state.routines.has(input.routineId)) {
        throw new NotFoundError('Routine', input.routineId);
      }
      if (input.dayId !== undefined && !state.routineDays.has(input.dayId)) {
        throw new NotFoundError('RoutineDay', input.dayId);
      }
      assertExercisesExist(input.exercises);
      input.exercises.forEach(assertWorkoutExerciseInput);

      const workout: Workout = compact({
        id: newId(),
        kind: input.kind,
        routineId: input.routineId,
        dayId: input.dayId,
        name: input.name,
        startedAt: input.startedAt ?? now(),
        accessoriesTracked: input.accessoriesTracked ? true : undefined,
        planSnapshot: input.planSnapshot?.map((i) => ({ ...i })),
        planGroupsSnapshot: input.planGroupsSnapshot?.map((g) => ({
          ...g,
          memberIds: [...g.memberIds],
        })),
        ownerId: LOCAL_USER_ID,
        createdBy: LOCAL_USER_ID,
      });
      const groups = buildWorkoutGroups(workout.id, input.groups, input.exercises, now());
      state.workouts.set(workout.id, workout);
      for (const row of groups.rows) state.workoutGroups.set(row.id, row);

      input.exercises.forEach((e, order) => {
        const built = buildWorkoutExercise(
          workout.id,
          order,
          e,
          e.origin ?? 'planned',
          groups.groupIdOf(order),
        );
        state.workoutExercises.set(built.exercise.id, built.exercise);
        built.sets.forEach((set, i) => {
          state.workoutSets.set(set.id, set);
          linkSet(set.id, e.sets[i]?.accessoryIds);
        });
      });
      return detail(workout);
    },

    async getById(id) {
      const found = state.workouts.get(id);
      return found && !found.deletedAt ? detail(found) : null;
    },

    async getInProgress() {
      const open = byStartedDesc(live().filter((w) => !w.finishedAt));
      const first = open[0];
      return first ? cloneWorkout(first) : null;
    },

    async listFinished(options) {
      let list = finished();
      if (options?.since !== undefined) {
        const since = options.since;
        list = list.filter((w) => w.startedAt >= since);
      }
      const offset = options?.offset ?? 0;
      const end = options?.limit === undefined ? undefined : offset + options.limit;
      return list.slice(offset, end).map(cloneWorkout);
    },

    async getLastFinishedForRoutine(routineId) {
      const found = finished().find((w) => w.routineId === routineId);
      return found ? cloneWorkout(found) : null;
    },

    async update(id, patch) {
      const current = assertEditableWorkout(getWorkout(id));
      const next = applyPatch(
        current,
        patch.name === undefined ? patch : { ...patch, name: assertWorkoutName(patch.name) },
      );
      state.workouts.set(id, next);
      return cloneWorkout(next);
    },

    async discard(id) {
      const workout = assertEditableWorkout(getWorkout(id));
      if (workout.finishedAt !== undefined) {
        throw new ValidationError('only a workout in progress can be discarded (use softDelete)');
      }
      for (const we of exercisesOf(id)) {
        for (const s of setsOf(we.id)) {
          unlinkSet(s.id);
          state.workoutSets.delete(s.id);
        }
        state.workoutExercises.delete(we.id);
      }
      for (const g of groupsOf(id)) state.workoutGroups.delete(g.id);
      state.workouts.delete(id);
    },

    async softDelete(id) {
      const workout = assertEditableWorkout(getWorkout(id));
      if (workout.finishedAt === undefined) {
        throw new ValidationError('a workout in progress cannot be deleted (use discard)');
      }
      workout.deletedAt = now();
    },

    async restore(id) {
      const workout = state.workouts.get(id);
      if (!workout) throw new NotFoundError('Workout', id);
      delete workout.deletedAt;
    },

    async updateWorkoutExercise(id, patch) {
      const we = getWorkoutExercise(id);
      if (patch.note !== undefined) {
        // Validated before mutating; the field stays truly absent when cleared.
        const next = withTodayNote(we, patch.note);
        if (next.note === undefined) delete we.note;
        else we.note = next.note;
      }
      if (patch.skipped !== undefined) we.skipped = patch.skipped;
      return cloneWorkoutExercise(we);
    },

    async addWorkoutExercises(workoutId, inputs, options) {
      assertEditableWorkout(getWorkout(workoutId));
      assertExercisesExist(inputs);
      inputs.forEach(assertWorkoutExerciseInput);
      const existing = exercisesOf(workoutId);
      const wanted =
        options?.afterOrder === undefined
          ? existing.length
          : Math.min(Math.max(options.afterOrder + 1, 0), existing.length);
      // Never inside a group: it would split it.
      const at = insertionPointOutsideGroups(
        resolveGroups(existing, groupsOf(workoutId)).items,
        wanted,
      );
      for (const e of existing) if (e.order >= at) e.order += inputs.length;
      const created = inputs.map((input, i) => {
        const built = buildWorkoutExercise(workoutId, at + i, input, 'added');
        state.workoutExercises.set(built.exercise.id, built.exercise);
        built.sets.forEach((set, j) => {
          state.workoutSets.set(set.id, set);
          linkSet(set.id, input.sets[j]?.accessoryIds);
        });
        return built.exercise;
      });
      return created.map(exerciseDetail);
    },

    async removeWorkoutExercise(id) {
      const we = { ...getWorkoutExercise(id) };
      for (const s of setsOf(id)) {
        unlinkSet(s.id);
        state.workoutSets.delete(s.id);
      }
      state.workoutExercises.delete(id);
      renumber(we.workoutId);
      await groupOps.afterItemRemoved(we.workoutId, we);
    },

    async reorderWorkoutExercises(workoutId, orderedIds) {
      assertEditableWorkout(getWorkout(workoutId));
      assertSameIds(
        exercisesOf(workoutId).map((e) => e.id),
        orderedIds,
        'orderedIds',
      );
      assertReorderKeepsGroups(exercisesOf(workoutId), groupsOf(workoutId), orderedIds);
      orderedIds.forEach((id, order) => {
        getWorkoutExercise(id).order = order;
      });
    },

    async createWorkoutGroup(workoutId, workoutExerciseIds, rests) {
      return { ...(await groupOps.create(workoutId, workoutExerciseIds, rests)) };
    },
    async updateWorkoutGroup(groupId, patch) {
      return { ...(await groupOps.update(groupId, patch)) };
    },
    async addToWorkoutGroup(groupId, workoutExerciseIds) {
      return { ...(await groupOps.addTo(groupId, workoutExerciseIds)) };
    },
    async removeFromWorkoutGroup(workoutExerciseId) {
      await groupOps.removeFrom(workoutExerciseId);
    },
    async deleteWorkoutGroup(groupId) {
      await groupOps.remove(groupId);
    },

    async addSet(workoutExerciseId) {
      getWorkoutExercise(workoutExerciseId);
      const existing = setsOf(workoutExerciseId);
      const last = existing[existing.length - 1];
      const set: WorkoutSet = compact({
        id: newId(),
        workoutExerciseId,
        setIndex: existing.length,
        source: 'added',
        weightKg: last?.weightKg,
        completed: false,
      });
      state.workoutSets.set(set.id, set);
      // S9 §2 "+ Serie": the new set copies the accessories of the previous one.
      if (last) linkSet(set.id, accessoryIdsOf(last.id));
      return readSet(set);
    },

    async removeSet(setId) {
      const set = getSet(setId);
      unlinkSet(setId);
      state.workoutSets.delete(setId);
      setsOf(set.workoutExerciseId).forEach((s, i) => {
        s.setIndex = i;
      });
    },

    async updateSet(setId, patch) {
      const current = getSet(setId);
      if (patch.weightKg !== undefined && patch.weightKg !== null) {
        assertNonNegativeNumber(patch.weightKg, 'weightKg');
      }
      if (patch.reps !== undefined && patch.reps !== null) {
        assertNonNegativeInt(patch.reps, 'reps');
      }
      if (patch.durationSeconds !== undefined && patch.durationSeconds !== null) {
        assertDurationSeconds(patch.durationSeconds);
      }
      const next = applyPatch(current, patch);
      state.workoutSets.set(setId, next);
      return readSet(next);
    },

    async setSetAccessories(setId, accessoryIds) {
      const set = getSet(setId);
      const ids = [...new Set(accessoryIds)];
      for (const id of ids) {
        if (!state.accessories.has(id)) throw new NotFoundError('Accessory', id);
      }
      unlinkSet(setId);
      const createdAt = now();
      for (const accessoryId of ids) {
        state.workoutSetAccessories.set(accessoryLinkKey(setId, accessoryId), {
          workoutSetId: setId,
          accessoryId,
          createdAt,
        });
      }
      return readSet(set);
    },

    async getExerciseHistory(exerciseId, options) {
      const limit =
        options?.limit === undefined ? undefined : assertPositiveInt(options.limit, 'limit');
      const workouts = byStartedDesc(
        live().filter(
          (w) =>
            w.id !== options?.excludeWorkoutId &&
            (options?.includeInProgress || w.finishedAt !== undefined),
        ),
      );
      const entries: ExerciseHistoryEntry[] = [];
      for (const workout of workouts) {
        for (const we of exercisesOf(workout.id)) {
          if (we.exerciseId !== exerciseId) continue;
          entries.push({
            workout: cloneWorkout(workout),
            workoutExercise: cloneWorkoutExercise(we),
            sets: setsOf(we.id).map(readSet),
          });
        }
        if (limit !== undefined && entries.length >= limit) break;
      }
      return limit === undefined ? entries : entries.slice(0, limit);
    },
  };
}
