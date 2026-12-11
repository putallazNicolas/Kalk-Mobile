/**
 * Domain services (V1 contract). Owned by the orchestrator.
 *
 * Services are pure orchestration on top of `Repositories`: they never touch storage directly,
 * so they work identically with the in-memory and the SQLite implementations.
 * Created with `createDomainServices(repos, options)`.
 */
import type {
  Accessory,
  Exercise,
  ID,
  ISODateString,
  PlanChangeDecision,
  Routine,
  TrackingType,
  Workout,
  WorkoutSet,
} from './entities';
import type {
  DataSnapshot,
  GroupRests,
  Repositories,
  RoutineDayDetail,
  WorkoutDetail,
} from './repositories';

export interface ServiceOptions {
  /** Injectable clock for tests. Defaults to () => new Date(). */
  now?: () => Date;
}

export interface SuggestedDay {
  routine: Routine;
  day: RoutineDayDetail;
  /** Exercises of the day, in order (for the "Entrenamiento de hoy" card). */
  exercises: Exercise[];
}

export interface PreviousSet {
  setIndex: number;
  weightKg?: number;
  reps?: number;
  /** Timed sets (v4). */
  durationSeconds?: number;
}

export interface PreviousPerformance {
  workoutId: ID;
  date: ISODateString;
  /** Completed sets of the last session that included the exercise, by setIndex. */
  sets: PreviousSet[];
  /**
   * v7: today's note of that same session ("La última vez", design/S10 N-5a, LastTimeNote).
   * Undefined when that session has none (an older note is NOT looked up).
   */
  note?: string;
  /**
   * V2: that session is only in the account (Workout.onlyInAccount). `sets` then holds just its
   * best set (bestSet, or bestTimeSet for "time" exercises) as setIndex 1, and `note` comes from
   * the digest, until the workout is downloaded.
   */
  fromDigest?: true;
}

export interface BestSet {
  weightKg: number;
  reps: number;
  /** Epley estimate of this set. */
  e1rmKg: number;
}

/**
 * Best timed set (design/S7 §3). Without load: the longest. With load (G2-3a): a set beats another
 * only with ≥ weight and ≥ time and at least one of them greater; among non-dominated sets the
 * "best" one shown is the longest (ties: heavier).
 */
export interface BestTimeSet {
  durationSeconds: number;
  /** Only for exercises that `usesLoad`. */
  weightKg?: number;
}

/** "time" (v4): a timed set no earlier set beats (S7 §3, G2-3a). */
export type PersonalRecordType = 'weight' | 'e1rm' | 'time';

export interface PersonalRecord {
  exerciseId: ID;
  exerciseName: string;
  type: PersonalRecordType;
  /**
   * New best, in kg. For type "time": the weight of the record set (0 when the exercise has no
   * load), so older readers keep a number.
   */
  valueKg: number;
  /** Previous best in kg, undefined if this is the first time the exercise is logged. */
  previousKg?: number;
  /** Type "time" only: the record set's seconds. */
  durationSeconds?: number;
  /** Type "time" only: the previous best timed set (the longest earlier one). */
  previousTime?: BestTimeSet;
  /**
   * v6 (AC-4b): set when this is a record within one combination of accessories (sorted ids;
   * [] = "sin accesorios") instead of the exercise's absolute record. Only reported for workouts
   * with accessoriesTracked, against earlier sets with exactly the same combination, and never
   * when the same set already is an absolute record of that type. `previousKg` / `previousTime`
   * are then the previous best of that combination. Undefined = absolute record, as before v6.
   */
  accessoryIds?: ID[];
}

export interface WorkoutSummaryExercise {
  workoutExerciseId: ID;
  exerciseId: ID;
  exerciseName: string;
  completedSets: number;
  totalSets: number;
  volumeKg: number;
  skipped: boolean;
  /** Completed set with the highest e1RM (ties: heavier weight). Undefined if none. */
  bestSet?: BestSet;
  /** "time" exercises (v4): the best completed timed set. */
  bestTimeSet?: BestTimeSet;
  /** v6: accessories of the set behind bestSet / bestTimeSet (the Resumen mark); [] = none. */
  bestSetAccessoryIds?: ID[];
  /** "time" exercises (v4): Σ durationSeconds of completed sets. */
  durationSecondsTotal: number;
  /** v5: the WorkoutGroup it belonged to. */
  groupId?: ID;
  /** v5: "A1", "B2"… when grouped. */
  groupLabel?: string;
  /** v7: today's note of this exercise in the workout (WorkoutExercise.note). */
  note?: string;
}

/** v5: a group in the summary ("SUPERSERIE A · 3 VUELTAS", S8 §3). */
export interface WorkoutSummaryGroup {
  groupId: ID;
  letter: string;
  /** 2 members: superset; 3+: circuit. */
  kind: GroupKind;
  /** Rounds done: the most completed sets of any member. */
  roundsDone: number;
  /** In order (A1, A2…). */
  workoutExerciseIds: ID[];
}

export interface WorkoutSummary {
  workout: Workout;
  /** finishedAt - startedAt (or now - startedAt while in progress), in whole seconds. */
  durationSeconds: number;
  completedSets: number;
  totalSets: number;
  /** Σ weightKg × reps over completed sets with both values (timed sets never count, S7 §3). */
  volumeKg: number;
  /** "En series por tiempo" (v4): Σ durationSeconds of completed timed sets. */
  timedSecondsTotal: number;
  /** Exercises with at least one completed set. */
  exerciseCount: number;
  exercises: WorkoutSummaryExercise[];
  /** v5 */
  groups: WorkoutSummaryGroup[];
  /**
   * PRs set in this workout vs. all workouts that started before it. Only reported when
   * there is a previous history for that exercise (first session is not a "PR").
   */
  personalRecords: PersonalRecord[];
  /**
   * V2: built from the WorkoutDigest of a workout only in the account (offline view): no groups,
   * no personalRecords, no group labels beyond the digest's, exerciseName from the local catalog.
   */
  fromDigest?: true;
}

export interface WorkoutListItem {
  workout: Workout;
  durationSeconds: number;
  volumeKg: number;
  completedSets: number;
}

export interface ExerciseProgressPoint {
  workoutId: ID;
  date: ISODateString;
  /** 0 for "time" exercises. */
  bestWeightKg: number;
  /** 0 for "time" exercises. */
  bestE1rmKg: number;
  volumeKg: number;
  /** "time" exercises (v4): the best timed set of that session (one line in Progreso, G2). */
  bestTimeSet?: BestTimeSet;
  /** Completed sets of that session, for the history list. */
  sets: WorkoutSet[];
  /** v7: today's note of the exercise in that session (shown under it in the history, N3). */
  note?: string;
  /**
   * V2: the session is only in the account: bests and volume come from its digest and `sets` is
   * empty. Left out when Progreso is filtered by accessories (the digest has no per-set data).
   */
  fromDigest?: true;
}

export interface WeeklyStat {
  /** Monday 00:00 local time of that week, ISO string. */
  weekStart: ISODateString;
  workouts: number;
  volumeKg: number;
}

export const EXPORT_FORMAT = 'gym-app-export';
/** v6 (AC-4b): Progreso's "Con X" / "Sin X". Sets that don't match are left out. */
export interface AccessoryFilter {
  accessoryId: ID;
  /** true: "Con X" (sets that used it); false: "Sin X" (sets that did not). */
  with: boolean;
}

/**
 * v2 (Ajustes UX): PlannedExercise has repsMode + plannedSets instead of sets + reps; WorkoutExercise
 * has plannedSetReps; Exercise has updatedAt and optional secondaryMuscleGroups / notes / archived.
 * v3 (Flexibilidad): Workout has kind, name (was dayNameSnapshot), planSnapshot,
 * planChangeDecision; WorkoutExercise has origin + plannedExerciseId; WorkoutSet has source;
 * Settings has restNotifications. Soft-deleted workouts are not exported.
 * v4 (En el gym): Exercise has trackingType + usesLoad; PlannedSet has durationSeconds;
 * WorkoutExercise has plannedSetDurations; WorkoutSet has durationSeconds. Older files import with
 * trackingType "reps" and no durations. An invalid row is reported and skipped (S7 §4).
 * v5 (Superseries): plannedGroups + workoutGroups arrays, groupId on planned and workout
 * exercises, Workout.planGroupsSnapshot. On import a group with < 2 members, members of another
 * day/workout or non-contiguous members is ungrouped and reported (ImportResult.skipped).
 * v6 (Accesorios, S9 §5): accessories + workoutSetAccessories + exerciseAccessories arrays,
 * Exercise.movementPattern + accessoriesChosen, Workout.accessoriesTracked,
 * Settings.accessoriesEnabled (hintsSeen is per device: not exported, kept on import). On import
 * an accessory matches an existing one by seedKey, else by name without case (never duplicated);
 * a link to a missing set or accessory is dropped and reported (ImportResult.skipped). Older
 * files import with no accessories and the catalog movementPattern ("isolation" for custom ones).
 * v7 (Notas, S10 §4): WorkoutExercise.note. PlannedExercise.notes is exported empty. Importing a
 * v1–v6 file merges every non-empty PlannedExercise.notes into its Exercise.notes with
 * mergeFixedNotes (same rule as the SQLite v7 migration) and empties it.
 * importAllData still accepts v1–v6 files and converts them.
 * v8 (V2 · etapa 1): routineWeeks (one per routine), RoutineDay.weekId, Routine.authorId. Older files
 * import with one week per routine and authorId = ownerId. Sync metadata (outbox, sync_state) is
 * per device and never exported.
 * v9 (V3): workoutComments (a coach's comments), Exercise.authorId and Routine.authorName. Older
 * files import with no comments and the owner as author.
 */
export const EXPORT_VERSION = 9;

/**
 * v7 merge of old Armar día notes into the fixed note (design/S10 N-2a; the owner's rule wins over
 * S10's "<rutina · día>:" prefix): texts go in as they are, in routine → day → exercise order.
 * Empty fixed note → the first text as is; otherwise each text is appended on a new line. Never
 * twice: a text (trimmed) equal to the whole fixed note or to one of its lines, or already added
 * from another routine, is skipped. Different texts for the same exercise are all added.
 */
export type MergeFixedNotes = (
  current: string | undefined,
  plannedNotes: string[],
) => string | undefined;

/** "superset" (SUPERSERIE) with 2 members, "circuit" (CIRCUITO) with 3+ (S8 SS-1a). */
export type GroupKind = 'superset' | 'circuit';

/**
 * Why a rest runs (S7 §7, S8 §3): after a set of an ungrouped exercise ("set", the exercise's
 * restSeconds), between members of a round ("exercise") or after the last member of a round or of
 * the group ("round").
 */
export type RestReason = 'set' | 'exercise' | 'round';

/**
 * One step of the execution order (S8 §2): a set, in the order it is done. Produced by the pure
 * `executionOrder(workout, options)` exported by @gym/core (used by Entrenando, the RestTimer and
 * the rest notification). Ungrouped exercises: their sets in order. Grouped: round by round
 * (A1, A2, …, An), rounds = the most sets of any member, members with no set in a round are
 * skipped. Skipped exercises are left out. Completed sets are included (the caller looks for the
 * first pending step), so sets added or removed mid-workout simply change the result.
 */
export interface ExecutionStep {
  workoutExerciseId: ID;
  setId: ID;
  setIndex: number;
  /** Grouped only: 1-based round and total rounds of the group. */
  round?: number;
  rounds?: number;
  groupId?: ID;
  /** "A1"… when grouped. */
  groupLabel?: string;
  /**
   * The rest to start after completing this step: grouped → restBetweenExercisesSeconds
   * ("exercise") or, for the last member present in the round, restBetweenRoundsSeconds
   * ("round"); ungrouped → the exercise's restSeconds ?? options.defaultRestSeconds ("set").
   * 0 = no rest (focus moves on directly).
   */
  restAfter: { seconds: number; reason: RestReason };
}

export type ExecutionOrderFn = (
  workout: Pick<WorkoutDetail, 'exercises' | 'groups'>,
  options: { defaultRestSeconds: number },
) => ExecutionStep[];

export interface ExportPayload {
  format: typeof EXPORT_FORMAT;
  version: number;
  exportedAt: ISODateString;
  /** App version that produced the file (informational). */
  appVersion?: string;
  data: DataSnapshot;
}

/** One structural change of a routine workout against its planSnapshot (design/S6 §5). */
export type PlanChangeItem =
  | { kind: 'added'; exerciseId: ID; exerciseName: string; sets: number; reps: string }
  | { kind: 'removed'; plannedExerciseId: ID; exerciseName: string }
  | { kind: 'setsChanged'; plannedExerciseId: ID; exerciseName: string; from: number; to: number }
  | { kind: 'reordered' }
  /** v5 (S8 §3 PlanChangesCard): "+ Superserie: Press banca + Búlgaras, 1:00 · 3:00". */
  | ({ kind: 'groupAdded'; exerciseNames: string[] } & GroupRests)
  /** "− Superserie A desarmada" (`letter` from the planned day order). */
  | { kind: 'groupRemoved'; plannedGroupId: ID; letter: string; size: number }
  /** "Superserie A: descansos 1:00 → 0:30". */
  | {
      kind: 'groupRestsChanged';
      plannedGroupId: ID;
      letter: string;
      size: number;
      from: GroupRests;
      to: GroupRests;
    }
  /** Members added to / taken out of a planned group. */
  | {
      kind: 'groupMembersChanged';
      plannedGroupId: ID;
      letter: string;
      added: string[];
      removed: string[];
    };

/**
 * What the "Actualizar <día>" card of the summary shows:
 * - "none": no structural change (or not a routine workout, or no planSnapshot): no card.
 * - "changed": `items` lists the changes; the card offers to update the routine.
 * - "routineChanged": the routine day was edited (or deleted) while training: the card only says
 *   "La rutina cambió mientras entrenabas. Editala en Rutinas".
 * - "decided": already answered (`decision`).
 */
export interface PlanChanges {
  status: 'none' | 'changed' | 'routineChanged' | 'decided';
  dayName?: string;
  items: PlanChangeItem[];
  decision?: PlanChangeDecision;
}

/** A record of the workout being deleted and the best it goes back to (design/S6 §4). */
export interface DeletionImpactRecord {
  exerciseId: ID;
  exerciseName: string;
  /** The best set excluding that workout; undefined if there was no earlier history. */
  previous?: BestSet;
  /** "time" exercises (v4): the best timed set excluding that workout. */
  previousTime?: BestTimeSet;
}

export interface ImportResult {
  exercises: number;
  routines: number;
  workouts: number;
  /** v4: rows that failed validation and were skipped, as short messages (S7 §4). */
  skipped?: string[];
}

/** One row of "Recientes" in the QuickAddSheet (design/S7 §2-3, RecentExerciseRow). */
export interface RecentExercise {
  exercise: Exercise;
  /** startedAt of the last non-deleted workout that included it. */
  lastDate: ISODateString;
  /** Completed sets of that session ("3 × 10 · 30 kg" / "3 × 0:45"). */
  lastSets: PreviousSet[];
}

/** One option of "Repetir un entreno libre" (RepeatFreeWorkoutRow). */
export interface RepeatableFreeWorkout {
  workout: Workout;
  /** In order, with the number of sets each had. */
  exercises: { exerciseId: ID; exerciseName: string; sets: number }[];
}

export interface DomainServices {
  /**
   * Creates a workout from a routine day: one WorkoutExercise per planned exercise (snapshotting
   * plannedSets count, a summary in plannedReps and plannedSetReps) and one WorkoutSet per planned set. Each set's weightKg is prefilled from the previous performance
   * of that exercise (same setIndex, else the last previous set); reps are left empty.
   * Rejects with ValidationError if another workout is in progress.
   */
  startWorkoutFromDay(dayId: ID): Promise<WorkoutDetail>;
  // v6: startWorkoutFromDay, startFreeWorkout, addExercisesToWorkout and repeatFreeWorkout give
  // the new sets their accessories exactly like startTrackingAccessories when
  // Settings.accessoriesEnabled (or the workout is already accessoriesTracked); otherwise none.
  /**
   * Starts an empty free workout (kind "free", name FREE_WORKOUT_DEFAULT_NAME). Rejects with
   * ValidationError if another workout is in progress. A free workout never advances the
   * suggested day of the routine.
   */
  startFreeWorkout(): Promise<WorkoutDetail>;
  /**
   * Adds exercises to a workout in progress right after the current one (`afterOrder`, end when
   * undefined): origin "added". G1-1 (v4): as many sets as the last non-deleted session with that
   * exercise had (1 if it is new), each prefilled from that session (weightKg; reps go to
   * plannedSetReps as placeholders, durations to plannedSetDurations). New exercise: plan "10"
   * ("reps") or DEFAULT_SET_DURATION_SECONDS ("time").
   */
  addExercisesToWorkout(
    workoutId: ID,
    exerciseIds: ID[],
    options?: { afterOrder?: number },
  ): Promise<WorkoutDetail>;
  /**
   * Day after the one of the last finished workout of the active routine (wrapping around).
   * First day if the routine was never trained or that day no longer exists.
   * null if there is no active routine or it has no days.
   */
  getSuggestedNextDay(): Promise<SuggestedDay | null>;
  /** Last finished session of the exercise (excluding `excludeWorkoutId`). */
  getPreviousPerformance(
    exerciseId: ID,
    options?: { excludeWorkoutId?: ID },
  ): Promise<PreviousPerformance | null>;
  /** Saves values and marks the set completed (completedAt = now). */
  completeSet(
    setId: ID,
    values: { weightKg?: number; reps?: number; durationSeconds?: number },
  ): Promise<WorkoutSet>;
  /**
   * Up to `limit` (8 in the app) exercises of non-deleted workouts, by the date of their last
   * workout, newest first (archived ones excluded). Includes the workout in progress.
   */
  getRecentExercises(limit: number): Promise<RecentExercise[]>;
  /** The last `limit` (2 in the app) finished free workouts with at least one exercise. */
  getRepeatableFreeWorkouts(limit: number): Promise<RepeatableFreeWorkout[]>;
  /**
   * "Repetir un entreno libre" (G1-3): adds the source workout's exercises, in order, to the empty
   * free workout in progress, each with the number of sets it had (values prefilled like
   * addExercisesToWorkout). Rejects with ValidationError if the target already has exercises.
   */
  repeatFreeWorkout(workoutId: ID, sourceWorkoutId: ID): Promise<WorkoutDetail>;
  /** Completed sets of an exercise in non-deleted workouts (for the conversion dialog, S7 §4). */
  countCompletedSets(exerciseId: ID): Promise<number>;
  /**
   * Changes how an exercise is logged (custom or catalog). With history, the conversion of S7 §4:
   * "reps" → "time" moves each set's reps to durationSeconds (clamped to 1..3600) and planned reps
   * that are a plain number to durationSeconds (rounded to the 5 s step, clamped to 5..600; else
   * DEFAULT_SET_DURATION_SECONDS); "time" → "reps" moves seconds to reps and planned durations to
   * reps strings. Only `usesLoad` changing never converts. The workout in progress is converted too.
   */
  changeTrackingType(
    exerciseId: ID,
    change: { trackingType: TrackingType; usesLoad?: boolean },
  ): Promise<Exercise>;
  /** Marks a set as not completed again (keeps values). */
  uncompleteSet(setId: ID): Promise<WorkoutSet>;

  // --- Accessories (v6, design/S9) ---
  /**
   * The accessories an exercise shows (its chips), by accessory `order`: when
   * `accessoriesChosen`, its ExerciseAccessory rows; otherwise the visible accessories whose
   * defaultPatterns include its movementPattern, at most MAX_ACCESSORIES_PER_EXERCISE. Never
   * hidden (isVisible false) or deleted ones. Independent of Settings.accessoriesEnabled.
   */
  getExerciseAccessories(exerciseId: ID): Promise<Accessory[]>;
  /**
   * Marks the workout accessoriesTracked (idempotent) and gives every pending set without
   * accessories of every exercise the AC-1a start (S9 §2): set N takes the accessories of set N of
   * the last finished accessoriesTracked workout with that exercise (extra sets repeat its last
   * set), kept only if still among getExerciseAccessories; with no such workout, all of
   * getExerciseAccessories (prendidos). Completed sets are never touched. Called when Entrenando
   * opens with accessories on and the workout not tracked yet (switch turned on mid-workout).
   */
  startTrackingAccessories(workoutId: ID): Promise<WorkoutDetail>;
  /**
   * AC-1a: turns `accessoryId` on or off in `setId` and in every PENDING set after it (higher
   * setIndex) of the same workout exercise. Completed sets are not changed, except `setId` itself.
   * Returns the exercise's sets.
   */
  setSetAccessory(setId: ID, accessoryId: ID, on: boolean): Promise<WorkoutSet[]>;
  /**
   * Accessories that can filter Progreso for an exercise: used in some of its completed sets and
   * missing from others (AC-4b: the filter only shows with both), by accessory `order`. Deleted
   * accessories included (their history exists).
   */
  getAccessoryFilters(exerciseId: ID): Promise<Accessory[]>;
  /**
   * Sets finishedAt = now (and notes, if given). A free workout still named
   * FREE_WORKOUT_DEFAULT_NAME gets "Libre · <group>" or "Libre · <group> y <group>" from the muscle
   * regions with the most completed sets (Piernas, Pecho, Espalda, Hombros, Brazos, Core…).
   */
  finishWorkout(workoutId: ID, options?: { notes?: string }): Promise<Workout>;
  /** Structural changes of a finished routine workout against its planSnapshot. */
  getPlanChanges(workoutId: ID): Promise<PlanChanges>;
  /**
   * "Actualizar <día>": applies the changes to the routine day in one transaction (set counts,
   * added and removed exercises, order; kg, reps and rest untouched) and stores decision
   * "applied". ValidationError unless getPlanChanges is "changed".
   */
  applyPlanChanges(workoutId: ID): Promise<void>;
  /** "Dejar la rutina como está": stores decision "kept". */
  keepPlan(workoutId: ID): Promise<void>;
  /** Records set in a finished workout and what each goes back to if it is deleted. */
  getDeletionImpact(workoutId: ID): Promise<DeletionImpactRecord[]>;
  getWorkoutSummary(workoutId: ID): Promise<WorkoutSummary>;
  /** Last finished workouts with their stats, most recent first. */
  getRecentWorkouts(limit: number): Promise<WorkoutListItem[]>;
  /**
   * One point per finished session including the exercise, oldest first. v6: with `filter`, only
   * the completed sets that match count (bests, volume and `sets`), and sessions left without
   * sets are dropped. Without it, exactly as before ("Todas").
   */
  getExerciseProgress(
    exerciseId: ID,
    options?: { filter?: AccessoryFilter },
  ): Promise<ExerciseProgressPoint[]>;
  /** Last `weeks` weeks including the current one, oldest first (empty weeks included). */
  getWeeklyStats(weeks: number): Promise<WeeklyStat[]>;
  exportAllData(options?: { appVersion?: string }): Promise<ExportPayload>;
  /**
   * Validates and replaces all data with the payload. Rejects with ValidationError on an
   * unknown format or a newer version. Older versions are migrated.
   */
  importAllData(payload: unknown): Promise<ImportResult>;
}

/** Shape of the factory implemented in packages/core/src/services. */
export type CreateDomainServices = (
  repos: Repositories,
  options?: ServiceOptions,
) => DomainServices;
