/**
 * Backend-agnostic business rules (validation, sorting, patch semantics, ordering).
 * Pure functions so the in-memory and SQLite repositories behave identically.
 */
import {
  EQUIPMENT,
  ACCESSORY_NAME_MAX_LENGTH,
  EXERCISE_NAME_MAX_LENGTH,
  FIXED_NOTE_MAX_LENGTH,
  TODAY_NOTE_MAX_LENGTH,
  MOVEMENT_PATTERNS,
  MUSCLE_GROUPS,
  NAME_MAX_LENGTH,
  DEFAULT_SETTINGS,
  REST_NOTIFICATION_STATES,
  SET_DURATION_MAX_SECONDS,
  TRACKING_TYPES,
  WORKOUT_NAME_MAX_LENGTH,
  ValidationError,
  WorkoutOnlyInAccountError,
  type Accessory,
  type Equipment,
  type Exercise,
  type ExerciseFilter,
  type ID,
  type MovementPattern,
  type MuscleGroup,
  type NewExerciseInput,
  type NewPlannedExerciseInput,
  type NewWorkoutExerciseInput,
  type Patch,
  type PlannedExercise,
  type PlannedExercisePatch,
  type Settings,
  type SettingsPatch,
  type TrackingType,
  type Workout,
  type WorkoutExercise,
  type WorkoutItemOrigin,
  type WorkoutSet,
} from '../contracts';
import { newId, normalizeText } from '../utils';

import { assertRestSeconds, defaultPlan, normalizePlan } from '../plan';

export * from './groups';
export * from './readOnly';

/** Trims `name`; it can't be empty nor longer than `max` characters (ValidationError). */
export function assertName(name: unknown, label = 'name', max?: number): string {
  if (typeof name !== 'string' || name.trim() === '') {
    throw new ValidationError(`${label} must not be empty`);
  }
  const trimmed = name.trim();
  if (max !== undefined && trimmed.length > max) {
    throw new ValidationError(`${label} must be at most ${max} characters`);
  }
  return trimmed;
}

/** Routine and day names: trimmed, 1..NAME_MAX_LENGTH. */
export function assertRoutineName(name: unknown, label = 'name'): string {
  return assertName(name, label, NAME_MAX_LENGTH);
}

/** Workout names: trimmed, 1..WORKOUT_NAME_MAX_LENGTH. */
export function assertWorkoutName(name: unknown): string {
  return assertName(name, 'name', WORKOUT_NAME_MAX_LENGTH);
}

const COPY_SUFFIX = ' (copia)';

/**
 * Name of a duplicated routine: "<name> (copia)". The base is truncated so the result still fits
 * NAME_MAX_LENGTH (otherwise duplicating a long name would produce an invalid one).
 */
export function copyName(name: string): string {
  const base = name.slice(0, NAME_MAX_LENGTH - COPY_SUFFIX.length).trimEnd();
  return `${base}${COPY_SUFFIX}`;
}

/** Deduplicated, valid secondary muscle groups without the primary one; `undefined` when none. */
export function normalizeSecondary(
  value: unknown,
  primary: MuscleGroup,
): MuscleGroup[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) throw new ValidationError('secondaryMuscleGroups must be an array');
  const result: MuscleGroup[] = [];
  for (const group of value) {
    assertMuscleGroup(group);
    if (group !== primary && !result.includes(group)) result.push(group);
  }
  return result.length > 0 ? result : undefined;
}

/** Trimmed notes; blank notes are treated as absent. */
export function normalizeNotes(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw new ValidationError('notes must be a string');
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

/**
 * v7: a user-typed note (fixed or today's). Trimmed; undefined/null/blank clears it (undefined);
 * ValidationError when not a string or longer than `maxLength`.
 */
export function normalizeBoundedNote(value: unknown, maxLength: number): string | undefined {
  const note = normalizeNotes(value);
  if (note !== undefined && note.length > maxLength) {
    throw new ValidationError(`notes must be at most ${maxLength} characters`);
  }
  return note;
}

export function assertMovementPattern(value: unknown): MovementPattern {
  if (!MOVEMENT_PATTERNS.includes(value as MovementPattern)) {
    throw new ValidationError(`invalid movementPattern: ${String(value)}`);
  }
  return value as MovementPattern;
}

export function assertTrackingType(value: unknown): TrackingType {
  if (!TRACKING_TYPES.includes(value as TrackingType)) {
    throw new ValidationError(`invalid trackingType: ${String(value)}`);
  }
  return value as TrackingType;
}

/** `trackingType` plus `usesLoad`, which only exists (as true) for "time" exercises. */
export function trackingFields(
  trackingType: unknown,
  usesLoad: unknown,
): { trackingType: TrackingType; usesLoad?: true } {
  const type = assertTrackingType(trackingType);
  if (usesLoad !== undefined && usesLoad !== null && typeof usesLoad !== 'boolean') {
    throw new ValidationError('usesLoad must be a boolean');
  }
  return type === 'time' && usesLoad === true
    ? { trackingType: type, usesLoad }
    : { trackingType: type };
}

/** A done timed set: whole seconds, 1..SET_DURATION_MAX_SECONDS. */
export function assertDurationSeconds(value: unknown, label = 'durationSeconds'): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > SET_DURATION_MAX_SECONDS
  ) {
    throw new ValidationError(
      `${label} must be an integer between 1 and ${SET_DURATION_MAX_SECONDS}`,
    );
  }
  return value;
}

/** Builds a new custom exercise (everything validated and normalized). */
export function buildCustomExercise(
  input: NewExerciseInput,
  fixed: { id: ID; now: string; ownerId: ID },
): Exercise {
  const muscleGroup = assertMuscleGroup(input.muscleGroup);
  return compact({
    id: fixed.id,
    name: assertName(input.name, 'name', EXERCISE_NAME_MAX_LENGTH),
    muscleGroup,
    secondaryMuscleGroups: normalizeSecondary(input.secondaryMuscleGroups, muscleGroup),
    equipment: input.equipment === undefined ? undefined : assertEquipment(input.equipment),
    notes: normalizeNotes(input.notes),
    ...trackingFields(input.trackingType ?? 'reps', input.usesLoad),
    movementPattern:
      input.movementPattern === undefined
        ? 'isolation'
        : assertMovementPattern(input.movementPattern),
    isCustom: true,
    createdAt: fixed.now,
    updatedAt: fixed.now,
    ownerId: fixed.ownerId,
    createdBy: fixed.ownerId,
  });
}

/** v7: the exercise with its fixed note set (any exercise, catalog included) or cleared. */
export function withFixedNote(current: Exercise, notes: string | null, now: string): Exercise {
  return compact({
    ...current,
    notes: normalizeBoundedNote(notes, FIXED_NOTE_MAX_LENGTH),
    updatedAt: now,
  });
}

/** v7: the workout exercise with today's note set (trimmed, cleared with ""/null, bounded). */
export function withTodayNote(current: WorkoutExercise, note: string | null): WorkoutExercise {
  return compact({ ...current, note: normalizeBoundedNote(note, TODAY_NOTE_MAX_LENGTH) });
}

/** Applies a validated patch to a custom exercise and bumps `updatedAt`. */
export function patchCustomExercise(
  current: Exercise,
  patch: Patch<NewExerciseInput>,
  now: string,
): Exercise {
  if (!current.isCustom) throw new ValidationError('catalog exercises cannot be modified');
  const muscleGroup =
    patch.muscleGroup === undefined ? current.muscleGroup : assertMuscleGroup(patch.muscleGroup);
  const secondary =
    patch.secondaryMuscleGroups === undefined
      ? current.secondaryMuscleGroups
      : patch.secondaryMuscleGroups;
  const equipment = patch.equipment === undefined ? current.equipment : patch.equipment;
  const notes = patch.notes === undefined ? current.notes : patch.notes;
  const trackingType = patch.trackingType ?? current.trackingType;
  const usesLoad =
    patch.usesLoad === undefined
      ? current.usesLoad
      : patch.usesLoad === null
        ? false
        : patch.usesLoad;
  return compact({
    ...current,
    usesLoad: undefined,
    ...trackingFields(trackingType, usesLoad),
    name:
      patch.name === undefined
        ? current.name
        : assertName(patch.name, 'name', EXERCISE_NAME_MAX_LENGTH),
    muscleGroup,
    movementPattern:
      patch.movementPattern === undefined
        ? current.movementPattern
        : patch.movementPattern === null
          ? 'isolation'
          : assertMovementPattern(patch.movementPattern),
    secondaryMuscleGroups: normalizeSecondary(secondary, muscleGroup),
    equipment: equipment === null ? undefined : equipment && assertEquipment(equipment),
    notes: normalizeNotes(notes),
    updatedAt: now,
  });
}

export function cloneExercise(e: Exercise): Exercise {
  return e.secondaryMuscleGroups
    ? { ...e, secondaryMuscleGroups: [...e.secondaryMuscleGroups] }
    : { ...e };
}

/** Names of accessories compare without case (S9 §1). */
export const accessoryNameKey = (name: string): string => name.trim().toLocaleLowerCase('es');

/**
 * Trimmed accessory name, 1..ACCESSORY_NAME_MAX_LENGTH, unique without case among the other
 * non-deleted accessories (ValidationError otherwise).
 */
export function assertAccessoryName(
  name: unknown,
  accessories: Accessory[],
  exceptId?: ID,
): string {
  const trimmed = assertName(name, 'name', ACCESSORY_NAME_MAX_LENGTH);
  const key = accessoryNameKey(trimmed);
  const taken = accessories.some(
    (a) => a.id !== exceptId && a.deletedAt === undefined && accessoryNameKey(a.name) === key,
  );
  if (taken) throw new ValidationError(`an accessory named "${trimmed}" already exists`);
  return trimmed;
}

export function cloneAccessory(a: Accessory): Accessory {
  return { ...a, defaultPatterns: [...a.defaultPatterns] };
}

/** Accessory ids sorted by the accessories' `order` (ties by id), without duplicates. */
export function sortAccessoryIds(ids: Iterable<ID>, orderOf: (id: ID) => number): ID[] {
  return [...new Set(ids)].sort((a, b) => orderOf(a) - orderOf(b) || (a < b ? -1 : a > b ? 1 : 0));
}

export function clonePlannedExercise(p: PlannedExercise): PlannedExercise {
  return { ...p, plannedSets: p.plannedSets.map((s) => ({ ...s })) };
}

export function cloneWorkout(w: Workout): Workout {
  return {
    ...w,
    ...(w.planSnapshot ? { planSnapshot: w.planSnapshot.map((i) => ({ ...i })) } : {}),
    ...(w.planGroupsSnapshot
      ? {
          planGroupsSnapshot: w.planGroupsSnapshot.map((g) => ({
            ...g,
            memberIds: [...g.memberIds],
          })),
        }
      : {}),
  };
}

export function cloneWorkoutExercise(w: WorkoutExercise): WorkoutExercise {
  return {
    ...w,
    plannedSetReps: [...w.plannedSetReps],
    ...(w.plannedSetDurations ? { plannedSetDurations: [...w.plannedSetDurations] } : {}),
  };
}

export function assertMuscleGroup(value: unknown): MuscleGroup {
  if (!MUSCLE_GROUPS.includes(value as MuscleGroup)) {
    throw new ValidationError(`invalid muscleGroup: ${String(value)}`);
  }
  return value as MuscleGroup;
}

export function assertEquipment(value: unknown): Equipment {
  if (!EQUIPMENT.includes(value as Equipment)) {
    throw new ValidationError(`invalid equipment: ${String(value)}`);
  }
  return value as Equipment;
}

export function assertPositiveInt(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new ValidationError(`${label} must be an integer >= 1`);
  }
  return value;
}

export function assertNonNegativeNumber(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new ValidationError(`${label} must be a number >= 0`);
  }
  return value;
}

export function assertNonNegativeInt(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new ValidationError(`${label} must be an integer >= 0`);
  }
  return value;
}

/** `plannedSetReps` of a workout snapshot: an array of strings. */
export function assertSetRepsList(value: unknown): string[] {
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) {
    throw new ValidationError('plannedSetReps must be an array of strings');
  }
  return value as string[];
}

/** Validates one exercise of a new workout (or one added later). */
export function assertWorkoutExerciseInput(e: NewWorkoutExerciseInput): void {
  assertNonNegativeInt(e.plannedSets, 'plannedSets');
  assertSetRepsList(e.plannedSetReps);
  if (e.plannedSetDurations !== undefined) {
    if (!Array.isArray(e.plannedSetDurations)) {
      throw new ValidationError('plannedSetDurations must be an array of numbers');
    }
    for (const d of e.plannedSetDurations) assertDurationSeconds(d, 'plannedSetDurations[]');
  }
  if (e.restSeconds !== undefined) assertNonNegativeInt(e.restSeconds, 'restSeconds');
  for (const s of e.sets) {
    if (s.weightKg !== undefined) assertNonNegativeNumber(s.weightKg, 'weightKg');
    if (s.reps !== undefined) assertNonNegativeInt(s.reps, 'reps');
    if (s.durationSeconds !== undefined) {
      assertDurationSeconds(s.durationSeconds);
      if (s.reps !== undefined)
        throw new ValidationError('a set cannot have reps and durationSeconds');
    }
  }
}

/** A workout exercise and its sets built from an input (sets always start pending, "planned"). */
export function buildWorkoutExercise(
  workoutId: ID,
  order: number,
  input: NewWorkoutExerciseInput,
  origin: WorkoutItemOrigin,
  groupId?: ID,
): { exercise: WorkoutExercise; sets: WorkoutSet[] } {
  const exercise: WorkoutExercise = compact({
    id: newId(),
    workoutId,
    exerciseId: input.exerciseId,
    groupId,
    order,
    origin,
    plannedExerciseId: input.plannedExerciseId,
    plannedSets: input.plannedSets,
    plannedReps: input.plannedReps,
    plannedSetReps: [...input.plannedSetReps],
    plannedSetDurations: input.plannedSetDurations ? [...input.plannedSetDurations] : undefined,
    restSeconds: input.restSeconds,
    notes: input.notes,
    skipped: false,
  });
  const sets = input.sets.map((s, setIndex) =>
    compact<WorkoutSet>({
      id: newId(),
      workoutExerciseId: exercise.id,
      setIndex,
      source: 'planned',
      weightKg: s.weightKg,
      reps: s.reps,
      durationSeconds: s.durationSeconds,
      completed: false,
    }),
  );
  return { exercise, sets };
}

const HINT_KEYS = Object.keys(DEFAULT_SETTINGS.hintsSeen) as (keyof Settings['hintsSeen'])[];

/** DEFAULT_SETTINGS under whatever is stored; `hintsSeen` is merged key by key. */
export function settingsWithDefaults(stored: Partial<SettingsPatch>): Settings {
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    hintsSeen: { ...DEFAULT_SETTINGS.hintsSeen, ...stored.hintsSeen },
  };
}

/** `current` with `patch` applied (absent keys unchanged; `hintsSeen` merged key by key). */
export function applySettingsPatch(current: Settings, patch: SettingsPatch): Settings {
  return {
    ...current,
    ...compact(patch),
    hintsSeen: { ...current.hintsSeen, ...compact(patch.hintsSeen ?? {}) },
  };
}

export function assertSettingsPatch(patch: SettingsPatch): void {
  if (patch.coachMode !== undefined && typeof patch.coachMode !== 'boolean') {
    throw new ValidationError('coachMode must be a boolean');
  }
  if (patch.accessoriesEnabled !== undefined && typeof patch.accessoriesEnabled !== 'boolean') {
    throw new ValidationError('accessoriesEnabled must be a boolean');
  }
  if (patch.hintsSeen !== undefined) {
    const hints: unknown = patch.hintsSeen;
    if (typeof hints !== 'object' || hints === null || Array.isArray(hints)) {
      throw new ValidationError('hintsSeen must be an object');
    }
    for (const [key, value] of Object.entries(hints)) {
      if (!HINT_KEYS.includes(key as (typeof HINT_KEYS)[number])) {
        throw new ValidationError(`unknown hint: ${key}`);
      }
      if (value !== undefined && typeof value !== 'boolean') {
        throw new ValidationError(`hintsSeen.${key} must be a boolean`);
      }
    }
  }
  if (
    patch.restNotifications !== undefined &&
    !REST_NOTIFICATION_STATES.includes(patch.restNotifications)
  ) {
    throw new ValidationError(`invalid restNotifications: ${String(patch.restNotifications)}`);
  }
  if (patch.unit !== undefined && patch.unit !== 'kg' && patch.unit !== 'lb') {
    throw new ValidationError(`invalid unit: ${String(patch.unit)}`);
  }
  if (patch.restTimerEnabled !== undefined && typeof patch.restTimerEnabled !== 'boolean') {
    throw new ValidationError('restTimerEnabled must be a boolean');
  }
}

/**
 * Applies a patch following the repository rules: absent/undefined = unchanged,
 * null = clear (key removed), anything else = set.
 */
export function applyPatch<T extends object>(base: T, patch: object): T {
  const result = { ...base } as Record<string, unknown>;
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    if (value === null) delete result[key];
    else result[key] = value;
  }
  return result as T;
}

/** Copy of an object with `undefined` values dropped (keeps optional fields truly absent). */
export function compact<T extends object>(obj: T): T {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) result[key] = value;
  }
  return result as T;
}

const collator = new Intl.Collator('es', { sensitivity: 'base' });

export function compareExercises(a: Exercise, b: Exercise): number {
  const byName = collator.compare(normalizeText(a.name), normalizeText(b.name));
  return byName !== 0 ? byName : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function matchesExerciseFilter(exercise: Exercise, filter?: ExerciseFilter): boolean {
  if (!filter) return !exercise.archived;
  if (filter.muscleGroup && exercise.muscleGroup !== filter.muscleGroup) return false;
  if (filter.customOnly && !exercise.isCustom) return false;
  if (!filter.includeArchived && exercise.archived) return false;
  if (filter.search) {
    const needle = normalizeText(filter.search.trim());
    if (needle && !normalizeText(exercise.name).includes(needle)) return false;
  }
  return true;
}

/** Throws unless `ordered` contains exactly the ids in `expected` (no duplicates, none missing). */
export function assertSameIds(expected: ID[], ordered: ID[], label: string): void {
  const set = new Set(ordered);
  if (
    ordered.length !== expected.length ||
    set.size !== ordered.length ||
    !expected.every((id) => set.has(id))
  ) {
    throw new ValidationError(`${label} must contain exactly the existing ids`);
  }
}

/** Validated plan fields for a new planned exercise (defaults to 3 × "10", "same"). */
export function buildPlannedFields(
  input: NewPlannedExerciseInput,
  trackingType: TrackingType = 'reps',
): {
  repsMode: PlannedExercise['repsMode'];
  plannedSets: PlannedExercise['plannedSets'];
  restSeconds: number | undefined;
} {
  const plan = normalizePlan(
    {
      repsMode: input.repsMode ?? 'same',
      plannedSets: input.plannedSets ?? defaultPlan(trackingType).plannedSets,
    },
    trackingType,
  );
  return {
    ...plan,
    restSeconds: assertRestSeconds(input.restSeconds),
  };
}

/**
 * Applies a planned-exercise patch (the caller checks the exerciseId reference). The plan is
 * validated as a whole after merging, so e.g. switching to "same" requires equal reps.
 */
export function patchPlannedExercise(
  current: PlannedExercise,
  patch: PlannedExercisePatch,
  trackingType: TrackingType = 'reps',
): PlannedExercise {
  const plan = normalizePlan(
    {
      repsMode: patch.repsMode ?? current.repsMode,
      plannedSets: patch.plannedSets ?? current.plannedSets,
    },
    trackingType,
  );
  if (patch.restSeconds !== undefined && patch.restSeconds !== null) {
    assertRestSeconds(patch.restSeconds);
  }
  return applyPatch(
    { ...current, ...plan },
    // v7: planned notes are never stored again.
    { ...patch, repsMode: undefined, plannedSets: undefined, notes: undefined },
  );
}

/** V2: a workout only in the account (digest, no rows) cannot be edited, deleted or finished. */
export function assertEditableWorkout<T extends { id: ID; onlyInAccount?: boolean }>(
  workout: T,
): T {
  if (workout.onlyInAccount === true) throw new WorkoutOnlyInAccountError([workout.id]);
  return workout;
}
