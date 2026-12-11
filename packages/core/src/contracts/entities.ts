/**
 * Domain entities (V1 contract). Owned by the orchestrator — do not edit from a feature branch.
 *
 * Conventions:
 * - All ids are opaque strings (UUID v4 generated locally).
 * - All timestamps are ISO 8601 strings in UTC (e.g. "2026-10-15T08:30:00.000Z").
 * - All weights are stored in kilograms. Unit conversion is a presentation concern.
 * - Optional values are `undefined` when absent (never `null`) in entities.
 */

export type ID = string;
export type ISODateString = string;

/** The only user in V1. Both `ownerId` and `createdBy` take this value. */
export const LOCAL_USER_ID = 'local-user';

/** Fields every user-owned entity carries, ready for multi-user in the future. */
export interface Owned {
  /** Who the entity belongs to (e.g. the athlete). */
  ownerId: ID;
  /** Who created it (e.g. a coach creating a routine for an athlete). */
  createdBy: ID;
}

export const MUSCLE_GROUPS = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'forearms',
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'core',
  'full_body',
  'cardio',
] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export const EQUIPMENT = [
  'barbell',
  'dumbbell',
  'machine',
  'cable',
  'bodyweight',
  'kettlebell',
  'band',
  'other',
] as const;
export type Equipment = (typeof EQUIPMENT)[number];

/** Max length of user-typed names (routine, day). Names are trimmed and can't be empty. */
export const NAME_MAX_LENGTH = 40;
/** Today's note (WorkoutExercise.note): what the NoteComposer accepts (design/S10). */
export const TODAY_NOTE_MAX_LENGTH = 280;
/**
 * The fixed note (Exercise.notes). The composer types up to TODAY_NOTE_MAX_LENGTH, but a note
 * merged from several old planned notes (v7) can be longer, and must stay editable.
 */
export const FIXED_NOTE_MAX_LENGTH = 1000;
/** Max length of a custom exercise name. */
export const EXERCISE_NAME_MAX_LENGTH = 60;

export const TRACKING_TYPES = ['reps', 'time'] as const;
/**
 * How an exercise's sets are logged (design/S7 §3, G2-1c): "reps" (weight × reps, the classic set)
 * or "time" (seconds, e.g. a plank; optionally with a load when `usesLoad`).
 */
export type TrackingType = (typeof TRACKING_TYPES)[number];

/** A done timed set: whole seconds, 1..SET_DURATION_MAX_SECONDS. */
export const SET_DURATION_MAX_SECONDS = 3600;
/** Planned duration of a timed set (DurationPicker): 5..600 s, in steps of 5 s (G2-4). */
export const PLANNED_DURATION_MIN_SECONDS = 5;
export const PLANNED_DURATION_MAX_SECONDS = 600;
export const DURATION_STEP_SECONDS = 5;
/** Target of a timed set that has no plan and no history yet (a new exercise added in the gym). */
export const DEFAULT_SET_DURATION_SECONDS = 30;

export const MOVEMENT_PATTERNS = [
  'push_upper',
  'pull',
  'push_lower',
  'hinge',
  'squat',
  'isolation',
] as const;
/**
 * Movement of an exercise (v6, design/S9 §4). Decides which accessories it shows by default
 * (AC-3c): straps on pulls, wrist wraps on upper-body pushes, knee sleeves on leg pushes, the belt
 * on squats and hinges. Custom exercises created before v6 are "isolation".
 */
export type MovementPattern = (typeof MOVEMENT_PATTERNS)[number];

export interface Exercise extends Owned {
  id: ID;
  /** Display name, in Spanish for the seeded catalog (e.g. "Sentadilla"). */
  name: string;
  muscleGroup: MuscleGroup;
  /** Other muscle groups it works (never includes `muscleGroup`). */
  secondaryMuscleGroups?: MuscleGroup[];
  equipment?: Equipment;
  /**
   * The fixed note ("nota fija", design/S10 N-1a): the user's own text, one per exercise, shown
   * every time it is trained (PinnedNote) and in Armar día, Progreso and the exercise detail. Also
   * on catalog exercises (ExerciseRepo.setNotes). v7: the old planned notes were merged into it.
   */
  notes?: string;
  /** true for exercises created by the user; false for the seeded catalog. */
  isCustom: boolean;
  /**
   * Hidden from pickers. Deleting a custom exercise that is already used by a planned exercise or a
   * workout archives it instead, so history keeps working.
   */
  archived?: boolean;
  /** "reps" for everything that existed before contracts v4. */
  trackingType: TrackingType;
  /**
   * Only meaningful for "time": the timed set also records a weight (plank with a plate, farmer's
   * walk). Undefined/false = no KG column. With "reps" the KG column is always there.
   */
  usesLoad?: boolean;
  /** v6: set for the whole seeded catalog; "isolation" for custom exercises until changed. */
  movementPattern: MovementPattern;
  /**
   * v6: true once the user chose the exercise's accessories from its ⋯ (ExerciseAccessorySheet).
   * Then its ExerciseAccessory rows are the list, even when there are none ("ninguno"); otherwise
   * the defaults by movementPattern apply. Undefined = false.
   */
  accessoriesChosen?: boolean;
  /**
   * V3 (docs/V3-PLAN.md §1): a coach's exercise copied to the student's catalog by an assigned
   * program. authorId ≠ the account = read-only. Undefined = ownerId.
   */
  authorId?: ID;
  /** V3, derived on read (never stored): authorId ≠ ownerId, so it cannot be edited or deleted. */
  readOnly?: boolean;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  // (propuesta, NOT in V1 until the owner approves) unilateral?: boolean;
}

export interface Routine extends Owned {
  id: ID;
  name: string;
  /** At most one non-archived routine is active at a time. */
  isActive: boolean;
  archived: boolean;
  /**
   * V2 (prepared for V3, docs/V2-PLAN.md): who wrote the routine. Today always the owner; tomorrow a
   * coach can author a routine owned by an athlete. Undefined = ownerId (rows before v8).
   * V3 (docs/V3-PLAN.md §11): authorId ≠ the account = an assigned program, read-only except
   * isActive and archived.
   */
  authorId?: ID;
  /** V3: the coach's name when assigned ("armado por Lucía"); kept after the link ends. */
  authorName?: string;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/**
 * V2 (prepared for V3): Program (Routine) → Week → Day. Every routine has exactly one week for now
 * and the app keeps showing a fixed routine; periodization comes later without a data migration.
 */
export interface RoutineWeek {
  id: ID;
  routineId: ID;
  /** 0-based position inside the routine. */
  order: number;
  /** Optional label ("Semana 1", "Descarga"); unused while there is one week. */
  name?: string;
}

export interface RoutineDay {
  id: ID;
  routineId: ID;
  /** V2: the RoutineWeek it belongs to (the routine's only week for now). Undefined before v8. */
  weekId?: ID;
  /** e.g. "Piernas A". */
  name: string;
  /** 0-based position inside the routine. Contiguous after any mutation. */
  order: number;
}

export const REPS_MODES = ['same', 'perSet'] as const;
/** "same": every set has the same reps. "perSet": each set has its own reps. */
export type RepsMode = (typeof REPS_MODES)[number];

/** Planned sets per exercise: 1..MAX_PLANNED_SETS. */
export const MAX_PLANNED_SETS = 20;
/** Rest is 0..MAX_REST_SECONDS in REST_STEP_SECONDS steps. 0 means "Sin descanso". */
export const MAX_REST_SECONDS = 600;
export const REST_STEP_SECONDS = 15;

/** One planned set. */
export interface PlannedSet {
  /**
   * "reps" exercises: free text on purpose ("5", "8-10", "AMRAP"). Normalized: trimmed, uppercase,
   * no spaces around "-". "time" exercises: always "" (kept as a string so older code and files
   * keep working; design/S7 §3 "never both").
   */
  reps: string;
  /**
   * "time" exercises only: target seconds, integer PLANNED_DURATION_MIN..MAX_SECONDS, multiple of
   * DURATION_STEP_SECONDS. Undefined for "reps" exercises.
   */
  durationSeconds?: number;
  /**
   * V3: the coach's planned load for the set, in kg (assigned programs; `computePlanDiff` compares
   * the completed weight against it). Undefined = nothing planned.
   */
  weightKg?: number;
  // Reserved for V4 (per-set load planning). V1 never reads or writes it:
  // load?: PlannedLoad;
}
// Reserved for the future (V1 has no RPE or %):
// export type PlannedLoad =
//   | { kind: 'kg'; value: number }
//   | { kind: 'pct1rm'; value: number }
//   | { kind: 'rpe'; value: number };

// ---------------------------------------------------------------------------
// Groups: supersets and circuits (design/S8, contracts v5)
// ---------------------------------------------------------------------------

/** UI limit of members per group (S8 §1); no technical limit beyond it. A group needs 2+. */
export const MIN_GROUP_SIZE = 2;
export const MAX_GROUP_SIZE = 6;
/** Rests of a new group (S8 §1). Both 0..MAX_REST_SECONDS, step REST_STEP_SECONDS; 0 = no rest. */
export const DEFAULT_REST_BETWEEN_EXERCISES_SECONDS = 60;
export const DEFAULT_REST_BETWEEN_ROUNDS_SECONDS = 180;

/**
 * A group of planned exercises of one day, done round by round (A1, A2, …, An, back to A1).
 * "SUPERSERIE" with 2 members, "CIRCUITO" with 3+ (derived, never stored). Membership lives on
 * each PlannedExercise (`groupId`), members are always contiguous in `order`, and letters/numbers
 * (A1, B2…) are computed from the day order. While grouped, the members' own `restSeconds` is
 * ignored. V2 sync: ids are client UUIDs; deleting sets `deletedAt` (tombstone, never purged).
 */
export interface PlannedGroup {
  id: ID;
  dayId: ID;
  /** After each member that is not the last of the round. */
  restBetweenExercisesSeconds: number;
  /** After the last member of a round (and after the whole group). */
  restBetweenRoundsSeconds: number;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  /** Tombstone (ungrouped or dissolved). Every read ignores deleted groups. */
  deletedAt?: ISODateString;
}

export interface PlannedExercise {
  id: ID;
  dayId: ID;
  exerciseId: ID;
  /** The PlannedGroup it belongs to (v5); undefined = not grouped. */
  groupId?: ID;
  /** 0-based position inside the day. Contiguous after any mutation. */
  order: number;
  repsMode: RepsMode;
  /**
   * One entry per planned set (length 1..MAX_PLANNED_SETS). Replaces the old `sets` + `reps`.
   * With repsMode "same", every entry has the same `reps`.
   */
  plannedSets: PlannedSet[];
  /**
   * Rest after each set, in seconds: integer 0..MAX_REST_SECONDS, multiple of REST_STEP_SECONDS.
   * 0 = "Sin descanso" (no rest timer). Undefined = not set (the app uses its default).
   */
  restSeconds?: number;
  /**
   * Deprecated (v7, design/S10 N-2a): the Armar día note no longer exists. The v7 migration and the
   * import of older files merge its text into Exercise.notes and leave it empty; repositories never
   * write it again. Kept so old data and files still parse.
   */
  notes?: string;
}

export const WORKOUT_KINDS = ['routine', 'free'] as const;
/** "routine": started from a routine day. "free": started empty (design/S6, "Entreno libre"). */
export type WorkoutKind = (typeof WORKOUT_KINDS)[number];

/** Name a free workout has until it is finished (then it gets "Libre · Piernas"). */
export const FREE_WORKOUT_DEFAULT_NAME = 'Entreno libre';
/** Workout names: trimmed, non-empty, at most this long. */
export const WORKOUT_NAME_MAX_LENGTH = 40;

/** One planned exercise as it was when a routine workout started (design/S6 §3). */
export interface PlanSnapshotItem {
  plannedExerciseId: ID;
  exerciseId: ID;
  /** Position in the day. */
  order: number;
  /** Number of planned sets. */
  sets: number;
}

/** One planned group as it was when a routine workout started (S8 §4). */
export interface PlanGroupSnapshotItem {
  plannedGroupId: ID;
  /** PlannedExercise ids, in order (A1, A2…). */
  memberIds: ID[];
  restBetweenExercisesSeconds: number;
  restBetweenRoundsSeconds: number;
}

export const PLAN_CHANGE_DECISIONS = ['applied', 'kept'] as const;
/** What the user chose on the "Actualizar <día>" card of the summary. */
export type PlanChangeDecision = (typeof PLAN_CHANGE_DECISIONS)[number];

/** A training session. In progress while `finishedAt` is undefined. */
export interface Workout extends Owned {
  id: ID;
  kind: WorkoutKind;
  /** Only for kind "routine" (undefined for free workouts). */
  routineId?: ID;
  dayId?: ID;
  /**
   * Display name. Routine: the day name when it started (survives renames/deletes; was
   * `dayNameSnapshot` before contracts v3). Free: FREE_WORKOUT_DEFAULT_NAME while in progress,
   * "Libre · Piernas" after finishing; the user can rename it.
   */
  name: string;
  startedAt: ISODateString;
  finishedAt?: ISODateString;
  notes?: string;
  /**
   * V2, local only (never synced or exported): an empty phone got just this row and its
   * WorkoutDigest at bootstrap; exercises and sets are in the account. Read-only (services reject
   * with WorkoutOnlyInAccountError) until SyncEngine.downloadWorkout brings it complete.
   */
  onlyInAccount?: boolean;
  /**
   * Routine workouts: the day's plan when it started, to compute the summary diff even if the
   * routine changes meanwhile. Undefined for free workouts and for workouts started before v3.
   */
  planSnapshot?: PlanSnapshotItem[];
  /** Set once the user answered the "Actualizar <día>" card (never asked again). */
  planChangeDecision?: PlanChangeDecision;
  /**
   * v5: the day's groups when the routine workout started (S8 §4), next to planSnapshot, for the
   * "Actualizar <día>" diff. Undefined for free workouts and workouts started before v5.
   */
  planGroupsSnapshot?: PlanGroupSnapshotItem[];
  /**
   * v6: accessories were on (Settings.accessoriesEnabled) when it started, so its sets carry them.
   * "Como la última vez" (AC-1a) reads the last finished workout with this flag: an older one
   * without it says nothing about accessories. Undefined = false.
   */
  accessoriesTracked?: boolean;
  /**
   * Soft delete (design/S6 "Deshacer"). Deleted workouts are kept as tombstones (V2 sync) and
   * every read filters them out: they never count for history, records or stats.
   */
  deletedAt?: ISODateString;
}

export const WORKOUT_ITEM_ORIGINS = ['planned', 'added'] as const;
/** "planned": came from the routine when the workout started. "added": added during it. */
export type WorkoutItemOrigin = (typeof WORKOUT_ITEM_ORIGINS)[number];

/**
 * A group of a workout (S8 §4): copied from the PlannedGroup when the workout starts, or built
 * during it ("Agrupar con…", `plannedGroupId` undefined). Same rules as PlannedGroup (2+ members,
 * contiguous, membership on WorkoutExercise.groupId, tombstone on delete).
 */
export interface WorkoutGroup {
  id: ID;
  workoutId: ID;
  /** The PlannedGroup it was copied from; undefined = built during the workout. */
  plannedGroupId?: ID;
  restBetweenExercisesSeconds: number;
  restBetweenRoundsSeconds: number;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  deletedAt?: ISODateString;
}

export interface WorkoutExercise {
  id: ID;
  workoutId: ID;
  exerciseId: ID;
  /** The WorkoutGroup it belongs to (v5); undefined = not grouped. The round of a set is its setIndex. */
  groupId?: ID;
  /** 0-based position inside the workout. Contiguous; editable during the workout. */
  order: number;
  /** "added" shows the AGREGADO tag. Free workouts: every exercise is "added". */
  origin: WorkoutItemOrigin;
  /** The PlannedExercise it came from (origin "planned", v3+). Undefined for older workouts. */
  plannedExerciseId?: ID;
  /** Snapshot: number of planned sets when the workout started. */
  plannedSets: number;
  /** Snapshot: summary label of the plan ("8-10" or "5 · 3 · 1"), for display. */
  plannedReps: string;
  /**
   * Snapshot: planned reps for each set, by setIndex. A rule change in the routine never alters a
   * workout in progress. A set added beyond the plan uses the last value as its placeholder.
   */
  plannedSetReps: string[];
  /**
   * Snapshot (v4): target seconds per set for "time" exercises, by setIndex, like plannedSetReps.
   * Undefined for "reps" exercises and for workouts started before v4.
   */
  plannedSetDurations?: number[];
  /** Snapshot of PlannedExercise.restSeconds (drives the rest timer; 0 = no timer). */
  restSeconds?: number;
  /** Legacy snapshot of PlannedExercise.notes (workouts before v7). Never written from v7 on. */
  notes?: string;
  /**
   * v7: today's note for this exercise in this workout ("nota de hoy", design/S10 N-3a): one per
   * exercise per workout; in a group, each member has its own. Trimmed, 1..TODAY_NOTE_MAX_LENGTH
   * chars; undefined = none.
   */
  note?: string;
  /** Set via the "saltar ejercicio" menu action. */
  skipped: boolean;
}

export interface WorkoutSet {
  id: ID;
  workoutExerciseId: ID;
  /** 0-based position inside the workout exercise. Contiguous after add/remove. */
  setIndex: number;
  /** "added": created with "+ Serie" during the workout (shows AGREGADA while pending). */
  source: WorkoutItemOrigin;
  /** "time" exercises: only when the exercise `usesLoad`. */
  weightKg?: number;
  /** "reps" exercises only (undefined on timed sets). */
  reps?: number;
  /** "time" exercises only (v4): whole seconds, 1..SET_DURATION_MAX_SECONDS. */
  durationSeconds?: number;
  completed: boolean;
  completedAt?: ISODateString;
  /**
   * v6, read-only: the accessories used in this set (its WorkoutSetAccessory rows), in accessory
   * `order`. Filled by every read that returns sets (getById, history, progress); never stored on
   * the set row and ignored by updateSet. Undefined or [] = none.
   */
  accessoryIds?: ID[];
}

// ---------------------------------------------------------------------------
// Accessories (v6, design/S9)
// ---------------------------------------------------------------------------

/** Names of accessories: trimmed, 1..14 characters, unique without case (S9 §1). */
export const ACCESSORY_NAME_MAX_LENGTH = 14;
/** An exercise shows at most this many accessories (AC-3c); Perfil has no limit. */
export const MAX_ACCESSORIES_PER_EXERCISE = 3;

export const ACCESSORY_SEED_KEYS = [
  'straps',
  'belt',
  'wrist_wraps',
  'knee_sleeves',
  'elbow_sleeves',
  'chalk',
] as const;
/** Stable key of a catalog accessory, the same on every device (V2 sync, import dedupe). */
export type AccessorySeedKey = (typeof ACCESSORY_SEED_KEYS)[number];

export interface Accessory extends Owned {
  id: ID;
  /** "Straps", "Cinturón", "Muñequeras", "Rodilleras", "Coderas", "Magnesio", or the user's. */
  name: string;
  /** Catalog accessories only. */
  seedKey?: AccessorySeedKey;
  isCustom: boolean;
  /** Ticked in Perfil ("los que usás"). Catalog ones start false. No limit. */
  isVisible: boolean;
  /** 0-based position in Perfil and in every list of chips. */
  order: number;
  /**
   * Exercises with one of these patterns show it by default (when the exercise has no
   * ExerciseAccessory rows). Custom accessories: [] (only shown where the user adds them).
   */
  defaultPatterns: MovementPattern[];
  createdAt: ISODateString;
  updatedAt: ISODateString;
  /** Soft delete (custom only): gone from Perfil and the chips; old sets keep showing the name. */
  deletedAt?: ISODateString;
}

/** One accessory used in one workout set (composite key workoutSetId + accessoryId). */
export interface WorkoutSetAccessory {
  workoutSetId: ID;
  accessoryId: ID;
  createdAt: ISODateString;
}

/**
 * The accessories an exercise shows, chosen from its ⋯ (ExerciseAccessorySheet). Only read when
 * `Exercise.accessoriesChosen`: otherwise the exercise uses `defaultPatterns` (at most 3).
 */
export interface ExerciseAccessory {
  exerciseId: ID;
  accessoryId: ID;
  /** 0-based position among the exercise's accessories. */
  order: number;
  updatedAt: ISODateString;
}

export type WeightUnit = 'kg' | 'lb';

export const REST_NOTIFICATION_STATES = ['unasked', 'on', 'off'] as const;
/**
 * Local notification when a rest ends (design/S6 §6). "unasked": the first rest shows the prompt
 * card. The iOS permission itself is read at runtime and never stored.
 */
export type RestNotificationState = (typeof REST_NOTIFICATION_STATES)[number];

/**
 * The "deslizá para eliminar" hints (design/S9 §3, AC-5a). Each one goes away for good with the
 * first real swipe there, or with its ✕.
 */
export interface SwipeHintsSeen {
  /** "Deslizá una serie a la izquierda para quitarla" under the sets in Entrenando. */
  swipeSet: boolean;
  /** "Deslizá para eliminar" next to "Últimos entrenamientos" in Hoy. */
  swipeWorkout: boolean;
  /** The first pending set peeks once, showing the red "Quitar" (SwipeTease). */
  swipeTease: boolean;
}

export interface Settings {
  unit: WeightUnit;
  /** Show the non-blocking rest timer after completing a set (when restSeconds is set). */
  restTimerEnabled: boolean;
  restNotifications: RestNotificationState;
  /**
   * v6 (S9): "Accesorios por serie" in Perfil. Off by default; off, accessories are not shown
   * anywhere (not even in the history), not recorded on new workouts, and nothing is deleted.
   */
  accessoriesEnabled: boolean;
  /**
   * v6. A patch may carry only some keys: the stored value is merged key by key, so
   * `update({ hintsSeen: { swipeSet: true } })` never resets the others. Per-device UI state: the
   * export carries it, but an import keeps the device's own value.
   */
  hintsSeen: SwipeHintsSeen;
  /**
   * v10+ (S12 «Soy profe»): shows the «Alumnos» tab and «Asignar a alumnos». Off by default; synced
   * like the other settings (key "coachMode") and exported.
   */
  coachMode: boolean;
}

/** What SettingsRepo.update takes: like Settings, but `hintsSeen` may carry only some keys. */
export type SettingsPatch = Partial<Omit<Settings, 'hintsSeen'>> & {
  hintsSeen?: Partial<SwipeHintsSeen>;
};

export const DEFAULT_SETTINGS: Settings = {
  unit: 'kg',
  restTimerEnabled: true,
  restNotifications: 'unasked',
  accessoriesEnabled: false,
  coachMode: false,
  hintsSeen: { swipeSet: false, swipeWorkout: false, swipeTease: false },
};
