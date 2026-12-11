import { LOCAL_USER_ID, type Exercise } from '../contracts';
import type { RepositoriesWithDigests } from '../sync/digestRepo';
import { EXERCISE_SEED, buildSeedAccessories, seedExerciseId } from '../seed';
import { createAccessoryRepo } from './accessories';
import { createBackupRepo } from './backup';
import { createCommentRepo } from './comments';
import { createDigestRepo } from './digests';
import { createExerciseRepo } from './exercises';
import { createRoutineRepo } from './routines';
import { createSettingsRepo } from './settings';
import { createEmptyState, type MemoryContext } from './state';
import { createWorkoutRepo } from './workouts';

export interface InMemoryRepositoriesOptions {
  /** Preload the exercise catalog. Default true. */
  seed?: boolean;
  /** Injectable clock for tests. Default `() => new Date()`. */
  now?: () => Date;
}

/** Builds the catalog rows for the seed (deterministic ids `seed-<key>`). */
export function buildSeedExercises(createdAt: string): Exercise[] {
  return EXERCISE_SEED.map((item) => ({
    id: seedExerciseId(item.key),
    name: item.name,
    muscleGroup: item.muscleGroup,
    equipment: item.equipment,
    ...(item.secondaryMuscleGroups
      ? { secondaryMuscleGroups: [...item.secondaryMuscleGroups] }
      : {}),
    movementPattern: item.movementPattern,
    trackingType: item.trackingType ?? 'reps',
    ...(item.usesLoad ? { usesLoad: true } : {}),
    isCustom: false,
    createdAt,
    updatedAt: createdAt,
    ownerId: LOCAL_USER_ID,
    createdBy: LOCAL_USER_ID,
  }));
}

export function createInMemoryRepositories(
  options: InMemoryRepositoriesOptions = {},
): RepositoriesWithDigests {
  const clock = options.now ?? (() => new Date());
  const ctx: MemoryContext = {
    state: createEmptyState(),
    now: () => clock().toISOString(),
  };
  // The catalog accessories always exist (S9 §5), like after the SQLite migration.
  for (const accessory of buildSeedAccessories(ctx.now())) {
    ctx.state.accessories.set(accessory.id, accessory);
  }
  if (options.seed ?? true) {
    for (const exercise of buildSeedExercises(ctx.now())) {
      ctx.state.exercises.set(exercise.id, exercise);
    }
  }
  return {
    exercises: createExerciseRepo(ctx),
    routines: createRoutineRepo(ctx),
    workouts: createWorkoutRepo(ctx),
    settings: createSettingsRepo(ctx),
    accessories: createAccessoryRepo(ctx),
    comments: createCommentRepo(ctx),
    backup: createBackupRepo(ctx),
    digests: createDigestRepo(ctx),
  };
}
