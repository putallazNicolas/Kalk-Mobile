import type {
  Accessory,
  Exercise,
  ExerciseAccessory,
  PlannedExercise,
  PlannedGroup,
  Routine,
  RoutineDay,
  RoutineWeek,
  Workout,
  WorkoutComment,
  WorkoutExercise,
  WorkoutGroup,
  WorkoutSet,
  WorkoutSetAccessory,
} from '../contracts';
import type { SqlDriver, SqlParam } from './driver';

/** Maps an entity type to its table. Column names equal property names. */
export interface TableSpec<T> {
  table: string;
  cols: readonly (keyof T & string)[];
  bools: readonly string[];
  /** Columns holding JSON text (arrays/objects). Absent = no JSON columns. */
  json?: readonly string[];
}

export const EXERCISES: TableSpec<Exercise> = {
  table: 'exercises',
  cols: [
    'id',
    'name',
    'muscleGroup',
    'secondaryMuscleGroups',
    'equipment',
    'notes',
    'trackingType',
    'usesLoad',
    'movementPattern',
    'accessoriesChosen',
    'isCustom',
    'archived',
    'createdAt',
    'updatedAt',
    'ownerId',
    'createdBy',
    'authorId',
  ],
  bools: ['isCustom', 'usesLoad', 'archived', 'accessoriesChosen'],
  json: ['secondaryMuscleGroups'],
};
export const ROUTINES: TableSpec<Routine> = {
  table: 'routines',
  cols: [
    'id',
    'name',
    'isActive',
    'archived',
    'createdAt',
    'updatedAt',
    'ownerId',
    'createdBy',
    'authorId',
    'authorName',
  ],
  bools: ['isActive', 'archived'],
};
export const ROUTINE_WEEKS: TableSpec<RoutineWeek> = {
  table: 'routine_weeks',
  cols: ['id', 'routineId', 'order', 'name'],
  bools: [],
};
export const ROUTINE_DAYS: TableSpec<RoutineDay> = {
  table: 'routine_days',
  cols: ['id', 'routineId', 'weekId', 'name', 'order'],
  bools: [],
};
export const PLANNED_EXERCISES: TableSpec<PlannedExercise> = {
  table: 'planned_exercises',
  cols: [
    'id',
    'dayId',
    'exerciseId',
    'groupId',
    'order',
    'repsMode',
    'plannedSets',
    'restSeconds',
    'notes',
  ],
  bools: [],
  json: ['plannedSets'],
};
export const PLANNED_GROUPS: TableSpec<PlannedGroup> = {
  table: 'planned_groups',
  cols: [
    'id',
    'dayId',
    'restBetweenExercisesSeconds',
    'restBetweenRoundsSeconds',
    'createdAt',
    'updatedAt',
    'deletedAt',
  ],
  bools: [],
};
export const WORKOUT_GROUPS: TableSpec<WorkoutGroup> = {
  table: 'workout_groups',
  cols: [
    'id',
    'workoutId',
    'plannedGroupId',
    'restBetweenExercisesSeconds',
    'restBetweenRoundsSeconds',
    'createdAt',
    'updatedAt',
    'deletedAt',
  ],
  bools: [],
};
export const WORKOUTS: TableSpec<Workout> = {
  table: 'workouts',
  cols: [
    'id',
    'routineId',
    'dayId',
    'kind',
    'name',
    'startedAt',
    'finishedAt',
    'notes',
    'planSnapshot',
    'planGroupsSnapshot',
    'planChangeDecision',
    'accessoriesTracked',
    'deletedAt',
    'ownerId',
    'createdBy',
    'onlyInAccount',
  ],
  bools: ['accessoriesTracked', 'onlyInAccount'],
  json: ['planSnapshot', 'planGroupsSnapshot'],
};
/** What travels in a sync payload: the local `onlyInAccount` mark stays on the phone. */
export const WORKOUTS_SYNC: TableSpec<Workout> = {
  ...WORKOUTS,
  cols: WORKOUTS.cols.filter((c) => c !== 'onlyInAccount'),
  bools: ['accessoriesTracked'],
};
export const WORKOUT_EXERCISES: TableSpec<WorkoutExercise> = {
  table: 'workout_exercises',
  cols: [
    'id',
    'workoutId',
    'exerciseId',
    'groupId',
    'order',
    'origin',
    'plannedExerciseId',
    'plannedSets',
    'plannedReps',
    'plannedSetReps',
    'plannedSetDurations',
    'restSeconds',
    'notes',
    'note',
    'skipped',
  ],
  bools: ['skipped'],
  json: ['plannedSetReps', 'plannedSetDurations'],
};
export const WORKOUT_SETS: TableSpec<WorkoutSet> = {
  table: 'workout_sets',
  cols: [
    'id',
    'workoutExerciseId',
    'setIndex',
    'source',
    'weightKg',
    'reps',
    'durationSeconds',
    'completed',
    'completedAt',
  ],
  bools: ['completed'],
};

export const ACCESSORIES: TableSpec<Accessory> = {
  table: 'accessory',
  cols: [
    'id',
    'name',
    'seedKey',
    'isCustom',
    'isVisible',
    'order',
    'defaultPatterns',
    'createdAt',
    'updatedAt',
    'deletedAt',
    'ownerId',
    'createdBy',
  ],
  bools: ['isCustom', 'isVisible'],
  json: ['defaultPatterns'],
};
export const WORKOUT_COMMENTS: TableSpec<WorkoutComment> = {
  table: 'workout_comments',
  cols: [
    'id',
    'workoutId',
    'authorId',
    'authorName',
    'text',
    'createdAt',
    'updatedAt',
    'readAt',
    'deletedAt',
  ],
  bools: [],
};
export const WORKOUT_SET_ACCESSORIES: TableSpec<WorkoutSetAccessory> = {
  table: 'workout_set_accessory',
  cols: ['workoutSetId', 'accessoryId', 'createdAt'],
  bools: [],
};
export const EXERCISE_ACCESSORIES: TableSpec<ExerciseAccessory> = {
  table: 'exercise_accessory',
  cols: ['exerciseId', 'accessoryId', 'order', 'updatedAt'],
  bools: [],
};

/** DB row -> entity: NULL becomes an absent key, 0/1 becomes boolean. */
export function fromRow<T>(spec: TableSpec<T>, row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const col of spec.cols) {
    const value = row[col];
    if (value === null || value === undefined) continue;
    if (spec.bools.includes(col)) out[col] = value === 1 || value === true;
    else if (spec.json?.includes(col)) out[col] = JSON.parse(String(value));
    else out[col] = value;
  }
  return out as T;
}

function toParams<T>(spec: TableSpec<T>, entity: T): SqlParam[] {
  const record = entity as Record<string, unknown>;
  return spec.cols.map((col) => {
    const value = record[col];
    if (value === undefined || value === null) return null;
    if (typeof value === 'boolean') return value ? 1 : 0;
    if (spec.json?.includes(col)) return JSON.stringify(value);
    return value as SqlParam;
  });
}

const q = (name: string): string => `"${name}"`;

export async function insertRow<T>(
  db: SqlDriver,
  spec: TableSpec<T>,
  entity: T,
  options: { orIgnore?: boolean } = {},
): Promise<void> {
  const cols = spec.cols.map(q).join(', ');
  const marks = spec.cols.map(() => '?').join(', ');
  const verb = options.orIgnore ? 'INSERT OR IGNORE' : 'INSERT';
  await db.run(`${verb} INTO ${spec.table} (${cols}) VALUES (${marks})`, toParams(spec, entity));
}

/**
 * Inserts the row or, when one with the same key exists, overwrites every other column in place
 * (an UPSERT, never INSERT OR REPLACE: that would delete the row first and cascade to its children).
 */
export async function upsertRow<T>(
  db: SqlDriver,
  spec: TableSpec<T>,
  entity: T,
  keyCols: readonly string[],
): Promise<void> {
  const cols = spec.cols.map(q).join(', ');
  const marks = spec.cols.map(() => '?').join(', ');
  const rest = spec.cols.filter((c) => !keyCols.includes(c));
  const action =
    rest.length === 0
      ? 'DO NOTHING'
      : `DO UPDATE SET ${rest.map((c) => `${q(c)} = excluded.${q(c)}`).join(', ')}`;
  await db.run(
    `INSERT INTO ${spec.table} (${cols}) VALUES (${marks}) ON CONFLICT(${keyCols.map(q).join(', ')}) ${action}`,
    toParams(spec, entity),
  );
}

/** Overwrites every column of the row with the entity's values (absent optional -> NULL). */
export async function updateRow<T extends { id: string }>(
  db: SqlDriver,
  spec: TableSpec<T>,
  entity: T,
): Promise<void> {
  const sets = spec.cols
    .filter((c) => c !== 'id')
    .map((c) => `${q(c)} = ?`)
    .join(', ');
  const params = toParams(spec, entity);
  const idIndex = spec.cols.indexOf('id');
  const values = params.filter((_, i) => i !== idIndex);
  await db.run(`UPDATE ${spec.table} SET ${sets} WHERE "id" = ?`, [...values, entity.id]);
}

export async function selectById<T>(
  db: SqlDriver,
  spec: TableSpec<T>,
  id: string,
): Promise<T | null> {
  const row = await db.first(`SELECT * FROM ${spec.table} WHERE "id" = ?`, [id]);
  return row ? fromRow(spec, row) : null;
}

export async function selectAll<T>(
  db: SqlDriver,
  spec: TableSpec<T>,
  where = '',
  params: SqlParam[] = [],
  orderBy = 'rowid',
): Promise<T[]> {
  const rows = await db.all(
    `SELECT * FROM ${spec.table} ${where ? `WHERE ${where}` : ''} ORDER BY ${orderBy}`,
    params,
  );
  return rows.map((r) => fromRow(spec, r));
}

export async function exists(db: SqlDriver, table: string, id: string): Promise<boolean> {
  return (await db.first(`SELECT 1 AS one FROM ${table} WHERE "id" = ?`, [id])) !== null;
}
