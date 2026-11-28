import {
  DEFAULT_SETTINGS,
  EQUIPMENT,
  EXPORT_FORMAT,
  EXPORT_VERSION,
  MUSCLE_GROUPS,
  PLAN_CHANGE_DECISIONS,
  REST_NOTIFICATION_STATES,
  SET_DURATION_MAX_SECONDS,
  TRACKING_TYPES,
  WORKOUT_ITEM_ORIGINS,
  WORKOUT_KINDS,
  ValidationError,
  type DataSnapshot,
  type Exercise,
  type ExportPayload,
  type ImportResult,
  type PlanSnapshotItem,
  type Settings,
  type TrackingType,
  type WorkoutSet,
} from '../contracts';
import { buildSeedExercises } from '../memory';
import { assertRestSeconds, normalizePlan } from '../plan';
import { assertSetRepsList, normalizeSecondary } from '../rules';
import { migrateExportPayload } from './exportMigrations';

type Row = Record<string, unknown>;

/** A row that is left out of the import (reported in `ImportResult.skipped`), not an abort. */
class SkippedRow extends Error {}

const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/** Field readers bound to one row, producing messages like `workouts[3].startedAt: ...`. */
class RowReader {
  constructor(
    private readonly row: Row,
    private readonly where: string,
  ) {}

  private fail(field: string, why: string): never {
    throw new ValidationError(`${this.where}.${field}: ${why}`);
  }

  raw(field: string): unknown {
    const v = this.row[field];
    return v === null ? undefined : v;
  }

  string(field: string, opts: { allowEmpty?: boolean } = {}): string {
    const v = this.raw(field);
    if (typeof v !== 'string' || (!opts.allowEmpty && v.trim() === '')) {
      this.fail(field, opts.allowEmpty ? 'must be a string' : 'must be a non-empty string');
    }
    return v;
  }

  optString(field: string): string | undefined {
    return this.raw(field) === undefined ? undefined : this.string(field, { allowEmpty: true });
  }

  optBool(field: string): boolean | undefined {
    return this.raw(field) === undefined ? undefined : this.bool(field);
  }

  /** Runs `read` and prefixes a ValidationError with the field path. */
  nested<T>(field: string, read: (value: unknown) => T): T {
    try {
      return read(this.raw(field));
    } catch (error) {
      if (error instanceof ValidationError) this.fail(field, error.message);
      throw error;
    }
  }

  bool(field: string): boolean {
    const v = this.raw(field);
    if (typeof v !== 'boolean') this.fail(field, 'must be a boolean');
    return v;
  }

  iso(field: string): string {
    const v = this.raw(field);
    if (typeof v !== 'string' || !ISO_RE.test(v) || Number.isNaN(Date.parse(v))) {
      this.fail(field, 'must be an ISO 8601 date string');
    }
    return v;
  }

  optIso(field: string): string | undefined {
    return this.raw(field) === undefined ? undefined : this.iso(field);
  }

  int(field: string, min: number): number {
    const v = this.raw(field);
    if (typeof v !== 'number' || !Number.isInteger(v) || v < min) {
      this.fail(field, `must be an integer >= ${min}`);
    }
    return v;
  }

  optInt(field: string, min: number): number | undefined {
    return this.raw(field) === undefined ? undefined : this.int(field, min);
  }

  optNumber(field: string, min: number): number | undefined {
    const v = this.raw(field);
    if (v === undefined) return undefined;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min) {
      this.fail(field, `must be a number >= ${min}`);
    }
    return v;
  }

  oneOf<T extends string>(field: string, allowed: readonly T[]): T {
    const v = this.raw(field);
    if (typeof v !== 'string' || !allowed.includes(v as T)) {
      this.fail(field, `must be one of ${allowed.join(', ')}`);
    }
    return v as T;
  }

  optOneOf<T extends string>(field: string, allowed: readonly T[]): T | undefined {
    return this.raw(field) === undefined ? undefined : this.oneOf(field, allowed);
  }
}

/** Drops keys whose value is undefined so optional fields stay truly absent. */
function clean<T extends object>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

/**
 * Validates every row of one table and returns cleaned copies (unknown keys dropped, `null`
 * turned into absent). Also rejects duplicate ids.
 */
function readTable<T extends { id: string }>(
  data: Row,
  table: string,
  read: (r: RowReader, index: number) => T,
  skipped: string[] = [],
): T[] {
  const rows = data[table];
  if (!Array.isArray(rows)) throw new ValidationError(`data.${table}: must be an array`);
  const seen = new Set<string>();
  const result: T[] = [];
  rows.forEach((raw: unknown, index) => {
    const where = `${table}[${index}]`;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw new ValidationError(`${where}: must be an object`);
    }
    const reader = new RowReader(raw as Row, where);
    let entity: T;
    try {
      entity = clean(read(reader, index));
    } catch (error) {
      if (error instanceof SkippedRow) {
        skipped.push(`${where}: ${error.message}`);
        return;
      }
      throw error;
    }
    if (seen.has(entity.id)) throw new ValidationError(`${where}.id: duplicate id "${entity.id}"`);
    seen.add(entity.id);
    result.push(entity);
  });
  return result;
}

function requireRef(ids: Set<string>, id: string, where: string, field: string, target: string) {
  if (!ids.has(id)) {
    throw new ValidationError(`${where}.${field}: references missing ${target} "${id}"`);
  }
}

function readPlanSnapshot(value: unknown): PlanSnapshotItem[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new ValidationError('must be an array');
  return value.map((raw: unknown, i) => {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw new ValidationError(`[${i}]: must be an object`);
    }
    const r = new RowReader(raw as Row, `[${i}]`);
    return {
      plannedExerciseId: r.string('plannedExerciseId'),
      exerciseId: r.string('exerciseId'),
      order: r.int('order', 0),
      sets: r.int('sets', 0),
    };
  });
}

/** Renumbers `setIndex` 0..n-1 per workout exercise following the current index order. */
function closeSetIndexGaps(sets: WorkoutSet[]): WorkoutSet[] {
  const indexes = new Map<string, number[]>();
  for (const s of sets) {
    indexes.set(s.workoutExerciseId, [...(indexes.get(s.workoutExerciseId) ?? []), s.setIndex]);
  }
  return sets.map((s) => {
    const setIndex = [...(indexes.get(s.workoutExerciseId) ?? [])]
      .sort((a, b) => a - b)
      .indexOf(s.setIndex);
    return setIndex === s.setIndex || setIndex < 0 ? s : { ...s, setIndex };
  });
}

/** `plannedSetDurations` of a workout snapshot: whole seconds. */
function readDurationList(value: unknown): number[] | undefined {
  if (value === undefined) return undefined;
  if (
    !Array.isArray(value) ||
    value.some(
      (v) => typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > SET_DURATION_MAX_SECONDS,
    )
  ) {
    throw new ValidationError(
      `must be an array of integers between 1 and ${SET_DURATION_MAX_SECONDS}`,
    );
  }
  return value as number[];
}

/** A set's seconds; one out of 1..3600 (or not an integer) skips the row instead of aborting. */
function readSetDuration(r: RowReader): number | undefined {
  const v = r.raw('durationSeconds');
  if (v === undefined) return undefined;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > SET_DURATION_MAX_SECONDS) {
    throw new SkippedRow(
      `durationSeconds must be an integer between 1 and ${SET_DURATION_MAX_SECONDS}`,
    );
  }
  return v;
}

function readSettings(raw: unknown): Settings {
  if (raw === undefined || raw === null) return { ...DEFAULT_SETTINGS };
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ValidationError('data.settings: must be an object');
  }
  const r = new RowReader(raw as Row, 'settings');
  return {
    unit: r.optOneOf('unit', ['kg', 'lb'] as const) ?? DEFAULT_SETTINGS.unit,
    restTimerEnabled:
      (raw as Row).restTimerEnabled === undefined
        ? DEFAULT_SETTINGS.restTimerEnabled
        : r.bool('restTimerEnabled'),
    restNotifications:
      r.optOneOf('restNotifications', REST_NOTIFICATION_STATES) ??
      DEFAULT_SETTINGS.restNotifications,
  };
}

export interface ValidateOptions {
  /** createdAt given to catalog exercises re-added because the payload lacks them. */
  seedCreatedAt: string;
}

/**
 * Validates the `data` section row by row and checks referential integrity. Returns a clean
 * snapshot, or throws a ValidationError naming the table and row index. Nothing is written here.
 *
 * - `workouts.routineId` / `dayId` pointing to missing rows are dropped (the routine may have
 *   been deleted before exporting).
 * - Catalog exercises (`seed-<key>`) absent from the payload are re-added, so a backup that
 *   predates a catalog update (or was hand-trimmed) never leaves the user without the catalog.
 */
export function validateSnapshot(rawData: unknown, options: ValidateOptions): DataSnapshot {
  return validateSnapshotWithSkipped(rawData, options).snapshot;
}

/**
 * Like `validateSnapshot`, and also returns the rows that were left out instead of aborting
 * (S7 §4): sets that do not fit their exercise's tracking type or whose duration is out of range.
 */
export function validateSnapshotWithSkipped(
  rawData: unknown,
  options: ValidateOptions,
): { snapshot: DataSnapshot; skipped: string[] } {
  const skipped: string[] = [];
  if (typeof rawData !== 'object' || rawData === null || Array.isArray(rawData)) {
    throw new ValidationError('data: must be an object');
  }
  const data = rawData as Row;

  const exercises = readTable<Exercise>(data, 'exercises', (r) => {
    const muscleGroup = r.oneOf('muscleGroup', MUSCLE_GROUPS);
    const trackingType = r.optOneOf('trackingType', TRACKING_TYPES) ?? 'reps';
    return {
      id: r.string('id'),
      name: r.string('name'),
      muscleGroup,
      secondaryMuscleGroups: r.nested('secondaryMuscleGroups', (v) =>
        normalizeSecondary(v, muscleGroup),
      ),
      equipment: r.optOneOf('equipment', EQUIPMENT),
      notes: r.optString('notes'),
      trackingType,
      // Only "time" exercises can add a weight; false is the same as absent.
      usesLoad: trackingType === 'time' && r.optBool('usesLoad') === true ? true : undefined,
      isCustom: r.bool('isCustom'),
      archived: r.optBool('archived'),
      createdAt: r.iso('createdAt'),
      updatedAt: r.iso('updatedAt'),
      ownerId: r.string('ownerId'),
      createdBy: r.string('createdBy'),
    };
  });
  const present = new Set(exercises.map((e) => e.id));
  for (const seed of buildSeedExercises(options.seedCreatedAt)) {
    if (!present.has(seed.id)) exercises.push(seed);
  }
  const exerciseIds = new Set(exercises.map((e) => e.id));
  const trackingOf = new Map<string, TrackingType>(exercises.map((e) => [e.id, e.trackingType]));

  const routines = readTable(data, 'routines', (r) => ({
    id: r.string('id'),
    name: r.string('name'),
    isActive: r.bool('isActive'),
    archived: r.bool('archived'),
    createdAt: r.iso('createdAt'),
    updatedAt: r.iso('updatedAt'),
    ownerId: r.string('ownerId'),
    createdBy: r.string('createdBy'),
  }));
  routines.forEach((routine, i) => {
    if (routine.isActive && routine.archived) {
      throw new ValidationError(`routines[${i}]: an archived routine cannot be active`);
    }
  });
  if (routines.filter((r) => r.isActive).length > 1) {
    throw new ValidationError('routines: more than one active routine');
  }
  const routineIds = new Set(routines.map((r) => r.id));

  const routineDays = readTable(data, 'routineDays', (r, i) => {
    const day = {
      id: r.string('id'),
      routineId: r.string('routineId'),
      name: r.string('name'),
      order: r.int('order', 0),
    };
    requireRef(routineIds, day.routineId, `routineDays[${i}]`, 'routineId', 'routine');
    return day;
  });
  const dayIds = new Set(routineDays.map((d) => d.id));

  const plannedExercises = readTable(data, 'plannedExercises', (r, i) => {
    const exerciseId = r.string('exerciseId');
    const p = {
      id: r.string('id'),
      dayId: r.string('dayId'),
      exerciseId,
      order: r.int('order', 0),
      ...r.nested('plannedSets', () =>
        normalizePlan(
          { repsMode: r.raw('repsMode'), plannedSets: r.raw('plannedSets') },
          trackingOf.get(exerciseId),
        ),
      ),
      restSeconds: r.nested('restSeconds', () => assertRestSeconds(r.raw('restSeconds'))),
      notes: r.optString('notes'),
    };
    requireRef(dayIds, p.dayId, `plannedExercises[${i}]`, 'dayId', 'routine day');
    requireRef(exerciseIds, p.exerciseId, `plannedExercises[${i}]`, 'exerciseId', 'exercise');
    return p;
  });

  const workouts = readTable(data, 'workouts', (r) => {
    const routineId = r.optString('routineId');
    const dayId = r.optString('dayId');
    return {
      id: r.string('id'),
      kind: r.oneOf('kind', WORKOUT_KINDS),
      // Dangling links are dropped: the workout keeps its name.
      routineId: routineId !== undefined && routineIds.has(routineId) ? routineId : undefined,
      dayId: dayId !== undefined && dayIds.has(dayId) ? dayId : undefined,
      name: r.string('name', { allowEmpty: true }),
      startedAt: r.iso('startedAt'),
      finishedAt: r.optIso('finishedAt'),
      notes: r.optString('notes'),
      planSnapshot: r.nested('planSnapshot', readPlanSnapshot),
      planChangeDecision: r.optOneOf('planChangeDecision', PLAN_CHANGE_DECISIONS),
      deletedAt: r.optIso('deletedAt'),
      ownerId: r.string('ownerId'),
      createdBy: r.string('createdBy'),
    };
  });
  const workoutIds = new Set(workouts.map((w) => w.id));

  const workoutExercises = readTable(data, 'workoutExercises', (r, i) => {
    const we = {
      id: r.string('id'),
      workoutId: r.string('workoutId'),
      exerciseId: r.string('exerciseId'),
      order: r.int('order', 0),
      origin: r.oneOf('origin', WORKOUT_ITEM_ORIGINS),
      plannedExerciseId: r.optString('plannedExerciseId'),
      plannedSets: r.int('plannedSets', 0),
      plannedReps: r.string('plannedReps', { allowEmpty: true }),
      plannedSetReps: r.nested('plannedSetReps', assertSetRepsList),
      plannedSetDurations: r.nested('plannedSetDurations', readDurationList),
      restSeconds: r.optInt('restSeconds', 0),
      notes: r.optString('notes'),
      skipped: r.bool('skipped'),
    };
    requireRef(workoutIds, we.workoutId, `workoutExercises[${i}]`, 'workoutId', 'workout');
    requireRef(exerciseIds, we.exerciseId, `workoutExercises[${i}]`, 'exerciseId', 'exercise');
    return we;
  });
  const workoutExerciseIds = new Set(workoutExercises.map((w) => w.id));
  const exerciseOfWorkoutExercise = new Map(workoutExercises.map((w) => [w.id, w.exerciseId]));

  const rowCount = Array.isArray(data.workoutSets) ? data.workoutSets.length : 0;
  const setRows = readTable(
    data,
    'workoutSets',
    (r, i) => {
      const s: WorkoutSet = {
        id: r.string('id'),
        workoutExerciseId: r.string('workoutExerciseId'),
        setIndex: r.int('setIndex', 0),
        source: r.oneOf('source', WORKOUT_ITEM_ORIGINS),
        weightKg: r.optNumber('weightKg', 0),
        reps: r.optInt('reps', 0),
        durationSeconds: readSetDuration(r),
        completed: r.bool('completed'),
        completedAt: r.optIso('completedAt'),
      };
      requireRef(
        workoutExerciseIds,
        s.workoutExerciseId,
        `workoutSets[${i}]`,
        'workoutExerciseId',
        'workout exercise',
      );
      const type = trackingOf.get(exerciseOfWorkoutExercise.get(s.workoutExerciseId) ?? '');
      if (type === 'time') {
        if (s.reps !== undefined) throw new SkippedRow('a timed set cannot have reps');
        if (s.completed && s.durationSeconds === undefined) {
          throw new SkippedRow('a completed timed set needs durationSeconds');
        }
      } else if (s.durationSeconds !== undefined) {
        throw new SkippedRow('a set of a reps exercise cannot have durationSeconds');
      }
      return s;
    },
    skipped,
  );
  // Skipped sets leave holes in setIndex: close them, keeping the file's order of rows.
  const workoutSets = setRows.length === rowCount ? setRows : closeSetIndexGaps(setRows);

  return {
    snapshot: {
      exercises,
      routines,
      routineDays,
      plannedExercises,
      workouts,
      workoutExercises,
      workoutSets,
      settings: readSettings(data.settings),
    },
    skipped,
  };
}

/** Full pipeline: envelope check + version migration + row validation. */
export function parseImportPayload(
  payload: unknown,
  options: ValidateOptions,
): { snapshot: DataSnapshot; skipped: string[] } {
  const migrated = migrateExportPayload(payload);
  return validateSnapshotWithSkipped(migrated.data, options);
}

/** Tombstones (soft-deleted workouts) stay on the device: the file has neither them nor their rows. */
export function withoutDeletedWorkouts(data: DataSnapshot): DataSnapshot {
  const workouts = data.workouts.filter((w) => w.deletedAt === undefined);
  const workoutIds = new Set(workouts.map((w) => w.id));
  const workoutExercises = data.workoutExercises.filter((e) => workoutIds.has(e.workoutId));
  const exerciseIds = new Set(workoutExercises.map((e) => e.id));
  const workoutSets = data.workoutSets.filter((s) => exerciseIds.has(s.workoutExerciseId));
  return { ...data, workouts, workoutExercises, workoutSets };
}

export function buildExportPayload(
  data: DataSnapshot,
  exportedAt: string,
  appVersion?: string,
): ExportPayload {
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt,
    ...(appVersion !== undefined ? { appVersion } : {}),
    data,
  };
}

export function importResultOf(snapshot: DataSnapshot, skipped: string[] = []): ImportResult {
  return {
    exercises: snapshot.exercises.length,
    routines: snapshot.routines.length,
    workouts: snapshot.workouts.length,
    ...(skipped.length > 0 ? { skipped } : {}),
  };
}

/**
 * e.g. "kalk-backup-2026-10-15.json" (the date in the device's local time). Before the Kalk rename
 * it was "gym-app-backup-…"; import reads the content, never the file name, so both still import.
 */
export function exportFileName(date: Date = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `kalk-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}
