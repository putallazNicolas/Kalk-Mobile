/**
 * Repository interfaces (V1 contract). Owned by the orchestrator.
 *
 * Rules for every implementation (in-memory, SQLite, future remote):
 * - Every method is async and every mutation is persisted before the promise resolves.
 * - Methods that receive an unknown id reject with `NotFoundError`.
 * - `ownerId` / `createdBy` / `id` / timestamps are filled by the implementation
 *   (V1: LOCAL_USER_ID); callers never pass them.
 * - In patch objects: a key that is absent (or `undefined`) means "leave unchanged";
 *   `null` means "clear this optional field".
 * - Returned objects are copies: mutating them never mutates stored state.
 * - Lists are returned in their natural order (`order` / `setIndex` ascending) unless noted.
 */
import type { WorkoutComment } from './coach';
import type {
  Accessory,
  Equipment,
  Exercise,
  ExerciseAccessory,
  ID,
  MovementPattern,
  MuscleGroup,
  PlannedExercise,
  PlannedGroup,
  PlannedSet,
  PlanGroupSnapshotItem,
  PlanSnapshotItem,
  RepsMode,
  Routine,
  RoutineDay,
  RoutineWeek,
  Settings,
  SettingsPatch,
  TrackingType,
  Workout,
  WorkoutExercise,
  WorkoutGroup,
  WorkoutItemOrigin,
  WorkoutKind,
  WorkoutSet,
  WorkoutSetAccessory,
} from './entities';

/** A patch where optional fields can be cleared with `null`. */
export type Patch<T> = { [K in keyof T]?: undefined extends T[K] ? T[K] | null : T[K] };

export class NotFoundError extends Error {
  constructor(entity: string, id: ID) {
    super(`${entity} not found: ${id}`);
    this.name = 'NotFoundError';
  }
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

/**
 * V2: the workout (or one that includes the exercise) is only in the account (Workout.onlyInAccount)
 * and must be downloaded complete (SyncEngine.downloadWorkout) before this change.
 */
export class WorkoutOnlyInAccountError extends Error {
  constructor(readonly workoutIds: ID[]) {
    super(`workout only in the account: ${workoutIds.join(', ')}`);
    this.name = 'WorkoutOnlyInAccountError';
  }
}

/**
 * V3 (docs/V3-PLAN.md §11): an assigned program (Routine.authorId ≠ the account) or a coach's copied
 * exercise (Exercise.authorId ≠ the account) is read-only on the student's phone. Routines still
 * allow setActive and archive.
 */
export class ReadOnlyByCoachError extends Error {
  constructor(
    readonly entity: 'routine' | 'exercise',
    readonly id: ID,
  ) {
    super(`${entity} is read-only (written by a coach): ${id}`);
    this.name = 'ReadOnlyByCoachError';
  }
}

// ---------------------------------------------------------------------------
// Exercises
// ---------------------------------------------------------------------------

export interface ExerciseFilter {
  muscleGroup?: MuscleGroup;
  /** Only custom exercises ("Propios" chip). */
  customOnly?: boolean;
  /** Archived exercises are excluded unless true. */
  includeArchived?: boolean;
  /** Case- and accent-insensitive substring match on name ("press" matches "Press banca"). */
  search?: string;
}

export interface NewExerciseInput {
  /** Trimmed; 1..EXERCISE_NAME_MAX_LENGTH chars. */
  name: string;
  muscleGroup: MuscleGroup;
  /** Duplicates and `muscleGroup` itself are dropped. */
  secondaryMuscleGroups?: MuscleGroup[];
  equipment?: Equipment;
  notes?: string;
  /** Defaults to "reps". Changing it on an exercise with history goes through DomainServices.changeTrackingType. */
  trackingType?: TrackingType;
  /** Only stored for "time" (false/undefined otherwise). */
  usesLoad?: boolean;
  /** v6. Defaults to "isolation". */
  movementPattern?: MovementPattern;
}

export interface ExerciseRepo {
  /** Sorted by name (Spanish locale, accent-insensitive). Archived excluded unless asked. */
  list(filter?: ExerciseFilter): Promise<Exercise[]>;
  /** Returns archived exercises too (history needs them). */
  getById(id: ID): Promise<Exercise | null>;
  /** Missing ids are skipped. Order follows `ids`. Archived included. */
  getByIds(ids: ID[]): Promise<Exercise[]>;
  /** Creates a custom exercise (`isCustom: true`). Rejects with ValidationError on an invalid name. */
  create(input: NewExerciseInput): Promise<Exercise>;
  /** Edits a custom exercise and bumps `updatedAt`. Catalog exercises reject with ValidationError. */
  update(id: ID, patch: Patch<NewExerciseInput>): Promise<Exercise>;
  /** Hides a custom exercise (`archived: true`). Catalog exercises reject with ValidationError. */
  archive(id: ID): Promise<Exercise>;
  /**
   * Removes a custom exercise. If it is referenced by any planned exercise or workout it is archived
   * instead (resolves `'archived'`); otherwise it is deleted (resolves `'deleted'`). Catalog exercises
   * reject with ValidationError.
   */
  delete(id: ID): Promise<'deleted' | 'archived'>;
  /**
   * v7: sets the fixed note (Exercise.notes) of ANY exercise, catalog included (the text is the
   * user's, design/S10 §3). Trimmed; "" or null clears it; ValidationError beyond
   * FIXED_NOTE_MAX_LENGTH. Updates updatedAt. `update` keeps rejecting catalog exercises.
   */
  setNotes(id: ID, notes: string | null): Promise<Exercise>;
}

// ---------------------------------------------------------------------------
// Routines
// ---------------------------------------------------------------------------

export interface RoutineListItem extends Routine {
  dayCount: number;
  /**
   * V3, derived on read (never stored): an assigned program (authorId ≠ ownerId). Hide edit, rename,
   * reorder and delete actions; activate, archive and training still work.
   */
  readOnly?: boolean;
}

export interface RoutineDayDetail extends RoutineDay {
  /** V3, derived on read: the day belongs to an assigned (read-only) routine. */
  readOnly?: boolean;
  exercises: PlannedExercise[];
  /** v5: the day's live groups (deleted ones excluded), in the order of their first member. */
  groups: PlannedGroup[];
}

/** Rests of a group; both 0..MAX_REST_SECONDS, step REST_STEP_SECONDS. */
export interface GroupRests {
  restBetweenExercisesSeconds: number;
  restBetweenRoundsSeconds: number;
}

export interface RoutineDetail extends Routine {
  /** V3, derived on read: see RoutineListItem.readOnly. */
  readOnly?: boolean;
  days: RoutineDayDetail[];
}

export interface NewPlannedExerciseInput {
  exerciseId: ID;
  /** Defaults to "same". */
  repsMode?: RepsMode;
  /** Defaults to 3 sets of "10". Reps are normalized; see PlannedSet. */
  plannedSets?: PlannedSet[];
  restSeconds?: number;
  /** Deprecated (v7): ignored, never stored. The note lives in Exercise.notes. */
  notes?: string;
}

/**
 * Validation on every write (ValidationError): 1..MAX_PLANNED_SETS sets, non-empty reps, with
 * repsMode "same" all reps equal, restSeconds an integer in 0..MAX_REST_SECONDS and a multiple of
 * REST_STEP_SECONDS.
 */
/** `notes` is deprecated (v7): ignored, never stored. */
export type PlannedExercisePatch = Patch<
  Pick<PlannedExercise, 'exerciseId' | 'repsMode' | 'plannedSets' | 'restSeconds' | 'notes'>
>;

export interface RoutineRepo {
  /** Sorted: active first, then by updatedAt desc. Archived routines excluded unless asked. */
  list(options?: { includeArchived?: boolean }): Promise<RoutineListItem[]>;
  getById(id: ID): Promise<RoutineDetail | null>;
  /** The active (non-archived) routine, if any. */
  getActive(): Promise<RoutineDetail | null>;
  /**
   * New routines start inactive, unarchived, with no days. Routine and day names are trimmed,
   * can't be empty and are at most NAME_MAX_LENGTH chars (ValidationError otherwise).
   */
  create(input: { name: string }): Promise<Routine>;
  update(id: ID, patch: { name?: string; archived?: boolean }): Promise<Routine>;
  /**
   * Makes `id` the only active routine (pass null to deactivate all).
   * Activating an archived routine unarchives it. Archiving an active routine deactivates it.
   */
  setActive(id: ID | null): Promise<void>;
  /** Deep copy (days + planned exercises). Name gets " (copia)". The copy is inactive. */
  duplicate(id: ID): Promise<Routine>;
  /** Deletes the routine with its days and planned exercises. Past workouts are kept. */
  delete(id: ID): Promise<void>;

  getDay(dayId: ID): Promise<RoutineDayDetail | null>;
  /** Appends a day at the end. */
  addDay(routineId: ID, input: { name: string }): Promise<RoutineDay>;
  updateDay(dayId: ID, patch: { name?: string }): Promise<RoutineDay>;
  deleteDay(dayId: ID): Promise<void>;
  /** `orderedDayIds` must contain exactly the routine's day ids. */
  reorderDays(routineId: ID, orderedDayIds: ID[]): Promise<void>;

  /** Appends planned exercises at the end of the day, in the given order. */
  addPlannedExercises(dayId: ID, inputs: NewPlannedExerciseInput[]): Promise<PlannedExercise[]>;
  updatePlannedExercise(id: ID, patch: PlannedExercisePatch): Promise<PlannedExercise>;
  deletePlannedExercise(id: ID): Promise<void>;
  /**
   * `orderedIds` must contain exactly the day's planned exercise ids. v5: an order that splits a
   * group (members not contiguous) is rejected with ValidationError (↑/↓ moves the whole block).
   */
  reorderPlannedExercises(dayId: ID, orderedIds: ID[]): Promise<void>;

  // Groups (v5, design/S8 §2). Every mutation keeps members contiguous and applies "minimum two":
  // a group left with one member is dissolved (tombstoned) and that exercise is ungrouped.
  // deletePlannedExercise and duplicate/delete of routines and days follow the same rules.
  /**
   * Groups 2..MAX_GROUP_SIZE ungrouped planned exercises of the same day (ValidationError
   * otherwise). Members are moved together to the position of the first one, keeping their
   * relative order. Rests default to DEFAULT_REST_BETWEEN_* .
   */
  createPlannedGroup(
    dayId: ID,
    plannedExerciseIds: ID[],
    rests?: Partial<GroupRests>,
  ): Promise<PlannedGroup>;
  updatePlannedGroup(groupId: ID, patch: Partial<GroupRests>): Promise<PlannedGroup>;
  /** Adds ungrouped exercises of the same day after the last member (max MAX_GROUP_SIZE). */
  addToPlannedGroup(groupId: ID, plannedExerciseIds: ID[]): Promise<PlannedGroup>;
  /** Takes one member out (placed right after the group); dissolves the group if 1 is left. */
  removeFromPlannedGroup(plannedExerciseId: ID): Promise<void>;
  /** "Desagrupar": every member is ungrouped (order unchanged) and the group is tombstoned. */
  deletePlannedGroup(groupId: ID): Promise<void>;
  /** Undo of "Desagrupar": clears the tombstone and regroups the given members. */
  restorePlannedGroup(groupId: ID, plannedExerciseIds: ID[]): Promise<PlannedGroup>;
}

// ---------------------------------------------------------------------------
// Workouts
// ---------------------------------------------------------------------------

export interface WorkoutExerciseDetail extends WorkoutExercise {
  sets: WorkoutSet[];
}

export interface WorkoutDetail extends Workout {
  exercises: WorkoutExerciseDetail[];
  /** v5: the workout's live groups, in the order of their first member. */
  groups: WorkoutGroup[];
}

/** A group of a new workout (copied from the plan); referenced by index from its exercises. */
export interface NewWorkoutGroupInput extends GroupRests {
  plannedGroupId?: ID;
}

/** One exercise of a new workout, or one added during it. */
export interface NewWorkoutExerciseInput {
  exerciseId: ID;
  /** Defaults to "planned" in `create`, always "added" in `addWorkoutExercises`. */
  origin?: WorkoutItemOrigin;
  plannedExerciseId?: ID;
  plannedSets: number;
  plannedReps: string;
  /** Planned reps per set (snapshot of PlannedExercise.plannedSets). */
  plannedSetReps: string[];
  /** Planned seconds per set ("time" exercises, v4). */
  plannedSetDurations?: number[];
  restSeconds?: number;
  /** Legacy (pre-v7 snapshot). Services no longer pass it. */
  notes?: string;
  /** v5: index into NewWorkoutInput.groups (members must be contiguous). */
  groupIndex?: number;
  /**
   * One entry per set; length is usually plannedSets. Sets are created with source "planned".
   * v6: `accessoryIds` creates the set's WorkoutSetAccessory rows (unknown or deleted ids are
   * dropped).
   */
  sets: { weightKg?: number; reps?: number; durationSeconds?: number; accessoryIds?: ID[] }[];
}

export interface NewWorkoutInput {
  kind: WorkoutKind;
  routineId?: ID;
  dayId?: ID;
  /** Day name (routine) or FREE_WORKOUT_DEFAULT_NAME (free). */
  name: string;
  planSnapshot?: PlanSnapshotItem[];
  /** v5 */
  planGroupsSnapshot?: PlanGroupSnapshotItem[];
  /** v5: groups referenced by NewWorkoutExerciseInput.groupIndex. */
  groups?: NewWorkoutGroupInput[];
  /** Defaults to now. */
  startedAt?: string;
  /** v6: Workout.accessoriesTracked. */
  accessoriesTracked?: boolean;
  /** Empty for a free workout. */
  exercises: NewWorkoutExerciseInput[];
}

/** One past session of a given exercise. */
export interface ExerciseHistoryEntry {
  workout: Workout;
  workoutExercise: WorkoutExercise;
  sets: WorkoutSet[];
}

export type WorkoutSetPatch = Patch<
  Pick<WorkoutSet, 'weightKg' | 'reps' | 'durationSeconds' | 'completed' | 'completedAt'>
>;

export type WorkoutPatch = Patch<
  Pick<Workout, 'finishedAt' | 'notes' | 'name' | 'planChangeDecision' | 'accessoriesTracked'>
>;

/**
 * Soft-deleted workouts (`deletedAt` set) are invisible to every method below except `restore`:
 * getById returns null, lists and history skip them. (Tombstones are kept for V2 sync.)
 */
export interface WorkoutRepo {
  /** Creates the workout, its exercises and sets atomically. */
  create(input: NewWorkoutInput): Promise<WorkoutDetail>;
  getById(id: ID): Promise<WorkoutDetail | null>;
  /** The most recent workout without `finishedAt`, if any. */
  getInProgress(): Promise<Workout | null>;
  /** Finished workouts, most recent (startedAt) first. */
  listFinished(options?: { limit?: number; offset?: number; since?: string }): Promise<Workout[]>;
  /** Most recent finished workout of a routine (by startedAt). */
  getLastFinishedForRoutine(routineId: ID): Promise<Workout | null>;
  /** `name` is trimmed; ValidationError if empty or longer than WORKOUT_NAME_MAX_LENGTH. */
  update(id: ID, patch: WorkoutPatch): Promise<Workout>;
  /**
   * Discards a workout IN PROGRESS: deletes it with its exercises and sets, for real (it never
   * reached the history). ValidationError if it is finished (use softDelete).
   */
  discard(id: ID): Promise<void>;
  /** Deletes a FINISHED workout: sets `deletedAt` (it disappears everywhere). */
  softDelete(id: ID): Promise<void>;
  /** Undo of softDelete: clears `deletedAt`. NotFoundError if the id never existed. */
  restore(id: ID): Promise<void>;

  /**
   * v7 `note`: today's note (trimmed; "" or null clears it; ValidationError beyond
   * TODAY_NOTE_MAX_LENGTH). Allowed on finished workouts too (editing the note from the summary).
   */
  updateWorkoutExercise(
    id: ID,
    patch: { skipped?: boolean; note?: string | null },
  ): Promise<WorkoutExercise>;
  /**
   * Inserts exercises (origin "added") right after the one at `afterOrder` (end when undefined),
   * in the given order, and renumbers the rest. Returns them with their sets.
   */
  addWorkoutExercises(
    workoutId: ID,
    inputs: NewWorkoutExerciseInput[],
    options?: { afterOrder?: number },
  ): Promise<WorkoutExerciseDetail[]>;
  /** Removes a workout exercise with its sets and renumbers the rest. */
  removeWorkoutExercise(id: ID): Promise<void>;

  // Groups during a workout (v5, S8 §3 GroupWithSheet). Same rules as the planned ones: 2..6
  // members, contiguous, "minimum two" (removeWorkoutExercise dissolves a group left with one).
  /** "Agrupar con…": groups 2..MAX_GROUP_SIZE ungrouped exercises of the workout, moved together. */
  createWorkoutGroup(
    workoutId: ID,
    workoutExerciseIds: ID[],
    rests?: Partial<GroupRests>,
  ): Promise<WorkoutGroup>;
  updateWorkoutGroup(groupId: ID, patch: Partial<GroupRests>): Promise<WorkoutGroup>;
  /** "Agregar al grupo": after the last member. */
  addToWorkoutGroup(groupId: ID, workoutExerciseIds: ID[]): Promise<WorkoutGroup>;
  /** "Sacar del grupo": placed right after the group; dissolves it if 1 member is left. */
  removeFromWorkoutGroup(workoutExerciseId: ID): Promise<void>;
  deleteWorkoutGroup(groupId: ID): Promise<void>;
  /** `orderedIds` must contain exactly the workout's exercise ids. */
  reorderWorkoutExercises(workoutId: ID, orderedIds: ID[]): Promise<void>;
  /**
   * Appends a set (setIndex = current count, source "added"). Copies weightKg from the last set,
   * and (v6) its accessories (S9 §2 "+ Serie").
   */
  addSet(workoutExerciseId: ID): Promise<WorkoutSet>;
  /** Removes a set (with its WorkoutSetAccessory rows) and re-indexes the remaining ones. */
  removeSet(setId: ID): Promise<void>;
  updateSet(setId: ID, patch: WorkoutSetPatch): Promise<WorkoutSet>;
  /**
   * v6: replaces the accessories of one set (any state). Ids are de-duplicated; unknown ids reject
   * with NotFoundError. Returns the set with its `accessoryIds`. The AC-1a carry-over to the
   * following pending sets is DomainServices.setSetAccessory.
   */
  setSetAccessories(setId: ID, accessoryIds: ID[]): Promise<WorkoutSet>;

  /**
   * Sessions that include `exerciseId`, most recent first. Only finished workouts unless
   * `includeInProgress`. `excludeWorkoutId` skips one workout (e.g. the current one).
   */
  getExerciseHistory(
    exerciseId: ID,
    options?: { limit?: number; excludeWorkoutId?: ID; includeInProgress?: boolean },
  ): Promise<ExerciseHistoryEntry[]>;
}

// ---------------------------------------------------------------------------
// Accessories (v6, design/S9)
// ---------------------------------------------------------------------------

export interface AccessoryRepo {
  /**
   * By `order`. Soft-deleted ones only with `includeDeleted` (the workout detail needs their names).
   * The 6 catalog accessories always exist (seeded by the migration and by createInMemoryRepositories).
   */
  list(options?: { includeDeleted?: boolean }): Promise<Accessory[]>;
  /**
   * CreateAccessorySheet: a custom accessory, isVisible true, defaultPatterns [], last `order`.
   * Name trimmed, 1..ACCESSORY_NAME_MAX_LENGTH; ValidationError if another non-deleted accessory
   * has the same name without case.
   */
  create(input: { name: string }): Promise<Accessory>;
  /** Tick/untick in Perfil, or rename a custom one (same name rules as create). */
  update(id: ID, patch: { isVisible?: boolean; name?: string }): Promise<Accessory>;
  /** Custom only (ValidationError for the catalog): soft delete; its sets keep the rows. */
  delete(id: ID): Promise<void>;
  /** The exercise's ExerciseAccessory rows, by `order` (meaningful only when accessoriesChosen). */
  getExerciseAccessories(exerciseId: ID): Promise<ExerciseAccessory[]>;
  /**
   * Replaces the exercise's rows with `accessoryIds` in that order and sets
   * `Exercise.accessoriesChosen` (0..MAX_ACCESSORIES_PER_EXERCISE ids, ValidationError beyond;
   * [] = "ninguno"). Applies to the next workouts and to the pending sets' chips.
   */
  setExerciseAccessories(exerciseId: ID, accessoryIds: ID[]): Promise<ExerciseAccessory[]>;
  /** Deletes the rows and clears accessoriesChosen: the defaults by movementPattern apply again. */
  resetExerciseAccessories(exerciseId: ID): Promise<void>;
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export interface SettingsRepo {
  /** Returns DEFAULT_SETTINGS merged with whatever is stored. */
  get(): Promise<Settings>;
  update(patch: SettingsPatch): Promise<Settings>;
}

// ---------------------------------------------------------------------------
// Backup (raw access for export/import)
// ---------------------------------------------------------------------------

/** Every stored row, grouped by table. Used by export/import. */
export interface DataSnapshot {
  exercises: Exercise[];
  routines: Routine[];
  routineDays: RoutineDay[];
  plannedExercises: PlannedExercise[];
  workouts: Workout[];
  workoutExercises: WorkoutExercise[];
  workoutSets: WorkoutSet[];
  /** v5 (tombstoned groups included, so V2 sync never resurrects them). */
  plannedGroups: PlannedGroup[];
  workoutGroups: WorkoutGroup[];
  /** v6 (soft-deleted ones included, like groups). */
  accessories: Accessory[];
  workoutSetAccessories: WorkoutSetAccessory[];
  exerciseAccessories: ExerciseAccessory[];
  /**
   * v8 (V2): Program → Week → Day. Optional so older snapshots still type-check; restoring one
   * without weeks creates one week per routine.
   */
  routineWeeks?: RoutineWeek[];
  /** v10 (V3): coaches' comments on the workouts. Optional so older snapshots still type-check. */
  workoutComments?: WorkoutComment[];
  settings: Settings;
}

// ---------------------------------------------------------------------------
// Workout comments (V3, docs/V3-PLAN.md §1)
// ---------------------------------------------------------------------------

/**
 * A coach's comments on the student's workouts. The phone never creates or edits them: they come
 * from the pull (`upsertFromSync`, which does not echo to the outbox) and the student only marks
 * them read.
 */
export interface WorkoutCommentRepo {
  /** Live (not deleted) comments of one workout, oldest first. */
  listByWorkout(workoutId: ID): Promise<WorkoutComment[]>;
  /** What a pulled row does: stores it as it came, with no outbox entry. */
  upsertFromSync(comment: WorkoutComment): Promise<void>;
  /** Sets `readAt` (now) when still unread; the only local write. NotFoundError for an unknown id. */
  markRead(id: ID): Promise<WorkoutComment>;
}

export interface BackupRepo {
  snapshot(): Promise<DataSnapshot>;
  /** Replaces ALL stored data with the snapshot, atomically. */
  restore(snapshot: DataSnapshot): Promise<void>;
}

// ---------------------------------------------------------------------------

export interface Repositories {
  exercises: ExerciseRepo;
  routines: RoutineRepo;
  workouts: WorkoutRepo;
  settings: SettingsRepo;
  /** v6 */
  accessories: AccessoryRepo;
  /** v10 (V3) */
  comments: WorkoutCommentRepo;
  backup: BackupRepo;
}
