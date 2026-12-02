import type { BackupRepo, DataSnapshot } from '../contracts';
import { createEmptyState, fullSettings, accessoryLinkKey, type MemoryContext } from './state';

import {
  cloneAccessory,
  cloneExercise,
  clonePlannedExercise,
  cloneWorkout,
  cloneWorkoutExercise,
} from '../rules';

const copyAll = <T extends object>(items: Iterable<T>, clone?: (item: T) => T): T[] =>
  [...items].map((i) => (clone ? clone(i) : { ...i }));

function toMap<T extends { id: string }>(items: T[], clone?: (item: T) => T): Map<string, T> {
  return new Map(items.map((i) => [i.id, clone ? clone(i) : { ...i }]));
}

export function createBackupRepo(ctx: MemoryContext): BackupRepo {
  return {
    async snapshot(): Promise<DataSnapshot> {
      const { state } = ctx;
      return {
        exercises: copyAll(state.exercises.values(), cloneExercise),
        routines: copyAll(state.routines.values()),
        routineDays: copyAll(state.routineDays.values()),
        plannedExercises: copyAll(state.plannedExercises.values(), clonePlannedExercise),
        plannedGroups: copyAll(state.plannedGroups.values()),
        workoutGroups: copyAll(state.workoutGroups.values()),
        workouts: copyAll(state.workouts.values(), cloneWorkout),
        workoutExercises: copyAll(state.workoutExercises.values(), cloneWorkoutExercise),
        workoutSets: copyAll(state.workoutSets.values()),
        accessories: copyAll(state.accessories.values(), cloneAccessory),
        workoutSetAccessories: copyAll(state.workoutSetAccessories.values()),
        exerciseAccessories: copyAll(state.exerciseAccessories.values()),
        settings: fullSettings(state.settings),
      };
    },

    async restore(snapshot) {
      // Build the complete new state first so a malformed snapshot cannot leave a half-restore.
      const next = createEmptyState();
      next.exercises = toMap(snapshot.exercises, cloneExercise);
      next.routines = toMap(snapshot.routines);
      next.routineDays = toMap(snapshot.routineDays);
      next.plannedExercises = toMap(snapshot.plannedExercises, clonePlannedExercise);
      next.plannedGroups = toMap(snapshot.plannedGroups);
      next.workoutGroups = toMap(snapshot.workoutGroups);
      next.workouts = toMap(snapshot.workouts, cloneWorkout);
      next.workoutExercises = toMap(snapshot.workoutExercises, cloneWorkoutExercise);
      next.workoutSets = toMap(snapshot.workoutSets);
      next.accessories = toMap(snapshot.accessories, cloneAccessory);
      next.workoutSetAccessories = new Map(
        snapshot.workoutSetAccessories.map((r) => [
          accessoryLinkKey(r.workoutSetId, r.accessoryId),
          { ...r },
        ]),
      );
      next.exerciseAccessories = new Map(
        snapshot.exerciseAccessories.map((r) => [
          accessoryLinkKey(r.exerciseId, r.accessoryId),
          { ...r },
        ]),
      );
      next.settings = { ...snapshot.settings };
      Object.assign(ctx.state, next);
    },
  };
}
