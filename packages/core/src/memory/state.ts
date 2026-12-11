import {
  type Accessory,
  type Exercise,
  type ExerciseAccessory,
  type ID,
  type PlannedExercise,
  type PlannedGroup,
  type Routine,
  type RoutineDay,
  type RoutineWeek,
  type Settings,
  type Workout,
  type WorkoutComment,
  type WorkoutDigest,
  type WorkoutExercise,
  type WorkoutGroup,
  type WorkoutSet,
  type WorkoutSetAccessory,
} from '../contracts';
import { settingsWithDefaults } from '../rules';

/** Plain in-memory tables, shared by all in-memory repositories of one instance. */
export interface MemoryState {
  exercises: Map<ID, Exercise>;
  routines: Map<ID, Routine>;
  routineWeeks: Map<ID, RoutineWeek>;
  routineDays: Map<ID, RoutineDay>;
  plannedExercises: Map<ID, PlannedExercise>;
  plannedGroups: Map<ID, PlannedGroup>;
  workouts: Map<ID, Workout>;
  workoutExercises: Map<ID, WorkoutExercise>;
  workoutGroups: Map<ID, WorkoutGroup>;
  workoutSets: Map<ID, WorkoutSet>;
  accessories: Map<ID, Accessory>;
  /** Keyed by `accessoryLinkKey(workoutSetId, accessoryId)`. */
  workoutSetAccessories: Map<string, WorkoutSetAccessory>;
  /** Keyed by `accessoryLinkKey(exerciseId, accessoryId)`. */
  exerciseAccessories: Map<string, ExerciseAccessory>;
  /** V3: a coach's comments on the workouts. */
  workoutComments: Map<ID, WorkoutComment>;
  settings: Partial<Settings>;
  /** Digests of the workouts only in the account (V2). */
  digests: Map<ID, WorkoutDigest>;
}

export interface MemoryContext {
  state: MemoryState;
  /** Current time as ISO string. */
  now: () => string;
}

/** Key of a composite-key link row (parent id + accessory id). */
export const accessoryLinkKey = (parentId: ID, accessoryId: ID): string =>
  `${parentId}|${accessoryId}`;

export function createEmptyState(): MemoryState {
  return {
    exercises: new Map(),
    routines: new Map(),
    routineWeeks: new Map(),
    routineDays: new Map(),
    plannedExercises: new Map(),
    plannedGroups: new Map(),
    workouts: new Map(),
    workoutExercises: new Map(),
    workoutGroups: new Map(),
    workoutSets: new Map(),
    accessories: new Map(),
    workoutSetAccessories: new Map(),
    exerciseAccessories: new Map(),
    workoutComments: new Map(),
    settings: {},
    digests: new Map(),
  };
}

export function fullSettings(stored: Partial<Settings>): Settings {
  return settingsWithDefaults(stored);
}
