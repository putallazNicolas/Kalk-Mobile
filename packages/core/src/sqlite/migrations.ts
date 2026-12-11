import { LOCAL_USER_ID, type PlannedSet } from '../contracts';
import { legacyPlan, legacyRestSeconds, legacySetReps } from '../legacy';
import { ACCESSORY_SEED, EXERCISE_SEED, seedAccessoryId, seedExerciseId } from '../seed';
import { mergeFixedNotes } from '../mergeFixedNotes';
import { convertPlannedSets } from '../trackingConversion';
import type { SqlDriver } from './driver';
import { MIGRATION_V8_STEPS } from './migrationV8';
import { MIGRATION_V9_STEPS } from './migrationV9';
import { MIGRATION_V10_STEPS } from './migrationV10';

/**
 * v6 (S9 §5): the 6 catalog accessories (hidden until the user ticks them) and the movement of
 * every catalog exercise already stored. Custom exercises keep the column default ("isolation").
 * Nothing else is touched: workouts, sets, records and settings stay exactly as they were.
 */
async function applySeedV6(db: SqlDriver): Promise<void> {
  const at = new Date().toISOString();
  for (const [order, item] of ACCESSORY_SEED.entries()) {
    await db.run(
      `INSERT OR IGNORE INTO accessory
         ("id","name","seedKey","isCustom","isVisible","order","defaultPatterns","createdAt","updatedAt","ownerId","createdBy")
       VALUES (?,?,?,0,0,?,?,?,?,?,?)`,
      [
        seedAccessoryId(item.key),
        item.name,
        item.key,
        order,
        JSON.stringify(item.defaultPatterns),
        at,
        at,
        LOCAL_USER_ID,
        LOCAL_USER_ID,
      ],
    );
  }
  for (const item of EXERCISE_SEED) {
    await db.run(`UPDATE exercises SET "movementPattern" = ? WHERE "id" = ? AND "isCustom" = 0`, [
      item.movementPattern,
      seedExerciseId(item.key),
    ]);
  }
}

/**
 * v7 (Notas, S10 §4): every non-empty planned note (Armar día) is merged into the fixed note of
 * its exercise (`exercises.notes`, catalog included) with mergeFixedNotes, in routine -> day ->
 * exercise order, and the planned notes are emptied (`updatedAt` is not bumped). Nothing else is touched: workouts (and their
 * `planSnapshot`), sets, records and summaries stay exactly as they were.
 */
async function mergePlannedNotesV7(db: SqlDriver): Promise<void> {
  const planned = await db.all<{ exerciseId: string; notes: string }>(
    `SELECT p."exerciseId" AS exerciseId, p."notes" AS notes
       FROM planned_exercises p
       LEFT JOIN routine_days d ON d."id" = p."dayId"
       LEFT JOIN routines r ON r."id" = d."routineId"
      WHERE p."notes" IS NOT NULL
      ORDER BY r."createdAt", r."id", d."order", p."order", p."id"`,
  );
  const byExercise = new Map<string, string[]>();
  for (const row of planned) {
    byExercise.set(row.exerciseId, [...(byExercise.get(row.exerciseId) ?? []), row.notes]);
  }
  for (const [exerciseId, texts] of byExercise) {
    const current = await db.first<{ notes: string | null }>(
      'SELECT "notes" FROM exercises WHERE "id" = ?',
      [exerciseId],
    );
    if (!current) continue;
    const merged = mergeFixedNotes(current.notes ?? undefined, texts);
    if (merged === undefined || merged === current.notes) continue;
    await db.run('UPDATE exercises SET "notes" = ? WHERE "id" = ?', [merged, exerciseId]);
  }
  await db.run('UPDATE planned_exercises SET "notes" = NULL WHERE "notes" IS NOT NULL');
}

/** A SQL statement, or a function for data conversions that are easier in code than in SQL. */
export type MigrationStep = string | ((db: SqlDriver) => Promise<void>);

export interface Migration {
  /** Strictly increasing, starting at 1. */
  version: number;
  /** Steps applied in order, all inside one transaction together with the version bump. */
  up: MigrationStep[];
}

/**
 * v2 (contracts "Ajustes UX"): per-set plan, editable exercises, snapshot of reps per set.
 *
 * Design:
 * - `exercises`: ADD COLUMN `secondaryMuscleGroups` (JSON text), `notes`, `archived`, `updatedAt`
 *   (backfilled with `createdAt`).
 * - `workout_exercises`: ADD COLUMN `plannedSetReps` (JSON array of strings), backfilled with
 *   `plannedSets` copies of `plannedReps` (capped at MAX_SNAPSHOT_SET_REPS; a set beyond the
 *   snapshot repeats the last value anyway).
 * - `planned_exercises`: rebuilt (create new table, convert row by row in code, drop the old one,
 *   rename) because the old NOT NULL `sets`/`reps` columns must go. `repsMode` TEXT and
 *   `plannedSets` (JSON array of `{ reps }`) hold the plan: a JSON column is simpler and more
 *   robust than a child table (the plan is always read and written as a whole, 1..20 entries).
 *   Every row becomes repsMode "same" with `sets` copies of `reps`; `restSeconds` is rounded to
 *   the nearest multiple of 15 and clamped to 0..600. Nothing else is touched.
 * Everything runs in the same transaction as the `user_version` bump, so a failure rolls back.
 */
async function convertPlannedExercises(db: SqlDriver): Promise<void> {
  const rows = await db.all<{
    id: string;
    dayId: string;
    exerciseId: string;
    order: number;
    sets: number;
    reps: string;
    restSeconds: number | null;
    notes: string | null;
  }>('SELECT * FROM planned_exercises ORDER BY rowid');
  for (const row of rows) {
    const plan = legacyPlan(row.sets, row.reps);
    await db.run(
      `INSERT INTO planned_exercises_v2
         ("id","dayId","exerciseId","order","repsMode","plannedSets","restSeconds","notes")
       VALUES (?,?,?,?,?,?,?,?)`,
      [
        row.id,
        row.dayId,
        row.exerciseId,
        row.order,
        plan.repsMode,
        JSON.stringify(plan.plannedSets),
        row.restSeconds === null ? null : legacyRestSeconds(row.restSeconds),
        row.notes,
      ],
    );
  }
}

async function convertWorkoutExercises(db: SqlDriver): Promise<void> {
  const rows = await db.all<{ id: string; plannedSets: number; plannedReps: string }>(
    'SELECT "id","plannedSets","plannedReps" FROM workout_exercises',
  );
  for (const row of rows) {
    await db.run('UPDATE workout_exercises SET "plannedSetReps" = ? WHERE "id" = ?', [
      JSON.stringify(legacySetReps(row.plannedSets, row.plannedReps)),
      row.id,
    ]);
  }
}

/**
 * v3 (contracts "Flexibilidad"): free workouts, soft delete, plan snapshot, added exercises.
 *
 * Design (only ADD / RENAME COLUMN, no table rebuilds, so existing rows are never rewritten):
 * - `workouts`: RENAME `dayNameSnapshot` to `name` (the values stay exactly the same), ADD `kind`
 *   (existing rows become 'routine'), `planSnapshot` (JSON, NULL for old workouts),
 *   `planChangeDecision` and `deletedAt` (NULL: nothing is deleted or decided).
 * - `workout_exercises`: ADD `origin` (existing rows become 'planned') and `plannedExerciseId`
 *   (NULL: old workouts have no link to the plan).
 * - `workout_sets`: ADD `source` (existing rows become 'planned').
 * - `settings` is a key/value table: `restNotifications` falls back to its default 'unasked'.
 * Runs in the same transaction as the `user_version` bump.
 */

/**
 * v4 (contracts "En el gym"): exercises tracked by time.
 *
 * Design (only ADD COLUMN, every new column nullable except `trackingType`, which defaults to
 * 'reps' so every existing row reads exactly as before; no row is rewritten by the ALTERs):
 * - `exercises`: ADD `trackingType` (DEFAULT 'reps') and `usesLoad` (NULL).
 * - `workout_exercises`: ADD `plannedSetDurations` (JSON array of seconds, NULL).
 * - `workout_sets`: ADD `durationSeconds` (NULL).
 * Seed v4 (docs/DECISIONS.md), only when the catalog is installed (some `seed-%` exercise exists;
 * a fresh install gets it from the seed instead): `seed-plank` becomes 'time' and
 * `seed-farmer-walk` 'time' + usesLoad, each ONLY if it has no workout sets; their planned
 * exercises (if any) are converted with the same rules as `changeTrackingType` so the plan stays
 * valid. The five new timed exercises are inserted when missing (by id).
 */
const SEED_V4_NEW: [id: string, name: string, group: string, secondary: string | null][] = [
  ['seed-side-plank', 'Plancha lateral por lado', 'core', null],
  ['seed-hollow-hold', 'Hollow hold', 'core', null],
  ['seed-wall-sit', 'Sentadilla isométrica en pared', 'quads', null],
  ['seed-dead-hang', 'Colgado en barra', 'back', JSON.stringify(['forearms'])],
  ['seed-l-sit', 'L-sit', 'core', null],
];

async function applySeedV4(db: SqlDriver): Promise<void> {
  const installed = await db.first(
    `SELECT 1 AS one FROM exercises WHERE "id" LIKE 'seed-%' LIMIT 1`,
  );
  if (!installed) return;
  const at = new Date().toISOString();
  for (const [id, usesLoad] of [
    ['seed-plank', null],
    ['seed-farmer-walk', 1],
  ] as const) {
    const hasSets = await db.first(
      `SELECT 1 AS one FROM workout_sets ws JOIN workout_exercises we ON we."id" = ws."workoutExerciseId"
       WHERE we."exerciseId" = ? LIMIT 1`,
      [id],
    );
    if (hasSets) continue;
    await db.run(
      `UPDATE exercises SET "trackingType" = 'time', "usesLoad" = ?, "updatedAt" = ? WHERE "id" = ?`,
      [usesLoad, at, id],
    );
    const planned = await db.all<{ id: string; plannedSets: string }>(
      'SELECT "id","plannedSets" FROM planned_exercises WHERE "exerciseId" = ?',
      [id],
    );
    for (const row of planned) {
      const plannedSets = convertPlannedSets(JSON.parse(row.plannedSets) as PlannedSet[], 'time');
      await db.run('UPDATE planned_exercises SET "plannedSets" = ? WHERE "id" = ?', [
        JSON.stringify(plannedSets),
        row.id,
      ]);
    }
  }
  for (const [id, name, group, secondary] of SEED_V4_NEW) {
    await db.run(
      `INSERT OR IGNORE INTO exercises
         ("id","name","muscleGroup","secondaryMuscleGroups","equipment","trackingType","isCustom","createdAt","updatedAt","ownerId","createdBy")
       VALUES (?,?,?,?,'bodyweight','time',0,?,?,?,?)`,
      [id, name, group, secondary, at, at, LOCAL_USER_ID, LOCAL_USER_ID],
    );
  }
}

/**
 * v5 (contracts "Superseries"): groups of exercises.
 *
 * Design (nothing existing is rewritten: two new tables and two nullable columns, so every
 * exercise reads as ungrouped):
 * - `planned_groups` and `workout_groups`: the rests and a `deletedAt` tombstone (V2 sync). Only
 *   `workout_groups` references its parent (a discarded workout takes its groups with it);
 *   `planned_groups.dayId` has no foreign key so a deleted day or routine can leave tombstones.
 * - `planned_exercises` and `workout_exercises`: ADD `groupId` (NULL), the membership.
 * - `workouts`: ADD `planGroupsSnapshot` (JSON, NULL: workouts started before v5 have none).
 */

/**
 * Schema history. Never edit an applied migration: append a new one.
 * Conventions: booleans are INTEGER 0/1, optional values are NULL, timestamps are ISO TEXT,
 * weights are REAL kilograms. Column names match entity property names (quoted).
 */
export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    up: [
      `CREATE TABLE exercises (
        "id" TEXT PRIMARY KEY NOT NULL,
        "name" TEXT NOT NULL,
        "muscleGroup" TEXT NOT NULL,
        "equipment" TEXT,
        "isCustom" INTEGER NOT NULL,
        "createdAt" TEXT NOT NULL,
        "ownerId" TEXT NOT NULL,
        "createdBy" TEXT NOT NULL
      )`,
      `CREATE TABLE routines (
        "id" TEXT PRIMARY KEY NOT NULL,
        "name" TEXT NOT NULL,
        "isActive" INTEGER NOT NULL,
        "archived" INTEGER NOT NULL,
        "createdAt" TEXT NOT NULL,
        "updatedAt" TEXT NOT NULL,
        "ownerId" TEXT NOT NULL,
        "createdBy" TEXT NOT NULL
      )`,
      `CREATE TABLE routine_days (
        "id" TEXT PRIMARY KEY NOT NULL,
        "routineId" TEXT NOT NULL REFERENCES routines("id") ON DELETE CASCADE,
        "name" TEXT NOT NULL,
        "order" INTEGER NOT NULL
      )`,
      `CREATE TABLE planned_exercises (
        "id" TEXT PRIMARY KEY NOT NULL,
        "dayId" TEXT NOT NULL REFERENCES routine_days("id") ON DELETE CASCADE,
        "exerciseId" TEXT NOT NULL REFERENCES exercises("id") ON DELETE RESTRICT,
        "order" INTEGER NOT NULL,
        "sets" INTEGER NOT NULL,
        "reps" TEXT NOT NULL,
        "restSeconds" INTEGER,
        "notes" TEXT
      )`,
      `CREATE TABLE workouts (
        "id" TEXT PRIMARY KEY NOT NULL,
        "routineId" TEXT REFERENCES routines("id") ON DELETE SET NULL,
        "dayId" TEXT REFERENCES routine_days("id") ON DELETE SET NULL,
        "dayNameSnapshot" TEXT NOT NULL,
        "startedAt" TEXT NOT NULL,
        "finishedAt" TEXT,
        "notes" TEXT,
        "ownerId" TEXT NOT NULL,
        "createdBy" TEXT NOT NULL
      )`,
      `CREATE TABLE workout_exercises (
        "id" TEXT PRIMARY KEY NOT NULL,
        "workoutId" TEXT NOT NULL REFERENCES workouts("id") ON DELETE CASCADE,
        "exerciseId" TEXT NOT NULL REFERENCES exercises("id") ON DELETE RESTRICT,
        "order" INTEGER NOT NULL,
        "plannedSets" INTEGER NOT NULL,
        "plannedReps" TEXT NOT NULL,
        "restSeconds" INTEGER,
        "notes" TEXT,
        "skipped" INTEGER NOT NULL
      )`,
      `CREATE TABLE workout_sets (
        "id" TEXT PRIMARY KEY NOT NULL,
        "workoutExerciseId" TEXT NOT NULL REFERENCES workout_exercises("id") ON DELETE CASCADE,
        "setIndex" INTEGER NOT NULL,
        "weightKg" REAL,
        "reps" INTEGER,
        "completed" INTEGER NOT NULL,
        "completedAt" TEXT
      )`,
      `CREATE TABLE settings (
        "key" TEXT PRIMARY KEY NOT NULL,
        "value" TEXT NOT NULL
      )`,
      `CREATE INDEX idx_exercises_name ON exercises("name")`,
      `CREATE INDEX idx_routines_active ON routines("isActive", "updatedAt")`,
      `CREATE INDEX idx_routine_days_routine ON routine_days("routineId", "order")`,
      `CREATE INDEX idx_planned_day ON planned_exercises("dayId", "order")`,
      `CREATE INDEX idx_planned_exercise ON planned_exercises("exerciseId")`,
      `CREATE INDEX idx_workouts_started ON workouts("startedAt")`,
      `CREATE INDEX idx_workouts_routine ON workouts("routineId", "startedAt")`,
      `CREATE INDEX idx_workouts_day ON workouts("dayId")`,
      `CREATE INDEX idx_workout_exercises_workout ON workout_exercises("workoutId", "order")`,
      `CREATE INDEX idx_workout_exercises_exercise ON workout_exercises("exerciseId")`,
      `CREATE INDEX idx_workout_sets_we ON workout_sets("workoutExerciseId", "setIndex")`,
    ],
  },
  {
    version: 2,
    up: [
      `ALTER TABLE exercises ADD COLUMN "secondaryMuscleGroups" TEXT`,
      `ALTER TABLE exercises ADD COLUMN "notes" TEXT`,
      `ALTER TABLE exercises ADD COLUMN "archived" INTEGER`,
      `ALTER TABLE exercises ADD COLUMN "updatedAt" TEXT NOT NULL DEFAULT ''`,
      `UPDATE exercises SET "updatedAt" = "createdAt"`,
      `ALTER TABLE workout_exercises ADD COLUMN "plannedSetReps" TEXT NOT NULL DEFAULT '[]'`,
      convertWorkoutExercises,
      `CREATE TABLE planned_exercises_v2 (
        "id" TEXT PRIMARY KEY NOT NULL,
        "dayId" TEXT NOT NULL REFERENCES routine_days("id") ON DELETE CASCADE,
        "exerciseId" TEXT NOT NULL REFERENCES exercises("id") ON DELETE RESTRICT,
        "order" INTEGER NOT NULL,
        "repsMode" TEXT NOT NULL,
        "plannedSets" TEXT NOT NULL,
        "restSeconds" INTEGER,
        "notes" TEXT
      )`,
      convertPlannedExercises,
      `DROP TABLE planned_exercises`,
      `ALTER TABLE planned_exercises_v2 RENAME TO planned_exercises`,
      `CREATE INDEX idx_planned_day ON planned_exercises("dayId", "order")`,
      `CREATE INDEX idx_planned_exercise ON planned_exercises("exerciseId")`,
    ],
  },
  {
    version: 3,
    up: [
      `ALTER TABLE workouts RENAME COLUMN "dayNameSnapshot" TO "name"`,
      `ALTER TABLE workouts ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'routine'`,
      `ALTER TABLE workouts ADD COLUMN "planSnapshot" TEXT`,
      `ALTER TABLE workouts ADD COLUMN "planChangeDecision" TEXT`,
      `ALTER TABLE workouts ADD COLUMN "deletedAt" TEXT`,
      `ALTER TABLE workout_exercises ADD COLUMN "origin" TEXT NOT NULL DEFAULT 'planned'`,
      `ALTER TABLE workout_exercises ADD COLUMN "plannedExerciseId" TEXT`,
      `ALTER TABLE workout_sets ADD COLUMN "source" TEXT NOT NULL DEFAULT 'planned'`,
    ],
  },
  {
    version: 4,
    up: [
      `ALTER TABLE exercises ADD COLUMN "trackingType" TEXT NOT NULL DEFAULT 'reps'`,
      `ALTER TABLE exercises ADD COLUMN "usesLoad" INTEGER`,
      `ALTER TABLE workout_exercises ADD COLUMN "plannedSetDurations" TEXT`,
      `ALTER TABLE workout_sets ADD COLUMN "durationSeconds" INTEGER`,
      applySeedV4,
    ],
  },
  {
    version: 5,
    up: [
      `CREATE TABLE planned_groups (
        "id" TEXT PRIMARY KEY NOT NULL,
        "dayId" TEXT NOT NULL,
        "restBetweenExercisesSeconds" INTEGER NOT NULL,
        "restBetweenRoundsSeconds" INTEGER NOT NULL,
        "createdAt" TEXT NOT NULL,
        "updatedAt" TEXT NOT NULL,
        "deletedAt" TEXT
      )`,
      `CREATE TABLE workout_groups (
        "id" TEXT PRIMARY KEY NOT NULL,
        "workoutId" TEXT NOT NULL REFERENCES workouts("id") ON DELETE CASCADE,
        "plannedGroupId" TEXT,
        "restBetweenExercisesSeconds" INTEGER NOT NULL,
        "restBetweenRoundsSeconds" INTEGER NOT NULL,
        "createdAt" TEXT NOT NULL,
        "updatedAt" TEXT NOT NULL,
        "deletedAt" TEXT
      )`,
      `CREATE INDEX idx_planned_groups_day ON planned_groups("dayId")`,
      `CREATE INDEX idx_workout_groups_workout ON workout_groups("workoutId")`,
      `ALTER TABLE planned_exercises ADD COLUMN "groupId" TEXT`,
      `ALTER TABLE workout_exercises ADD COLUMN "groupId" TEXT`,
      `ALTER TABLE workouts ADD COLUMN "planGroupsSnapshot" TEXT`,
    ],
  },
  {
    version: 6,
    up: [
      `ALTER TABLE exercises ADD COLUMN "movementPattern" TEXT NOT NULL DEFAULT 'isolation'`,
      `ALTER TABLE exercises ADD COLUMN "accessoriesChosen" INTEGER`,
      `ALTER TABLE workouts ADD COLUMN "accessoriesTracked" INTEGER`,
      `CREATE TABLE accessory (
        "id" TEXT PRIMARY KEY NOT NULL,
        "name" TEXT NOT NULL,
        "seedKey" TEXT,
        "isCustom" INTEGER NOT NULL,
        "isVisible" INTEGER NOT NULL,
        "order" INTEGER NOT NULL,
        "defaultPatterns" TEXT NOT NULL,
        "createdAt" TEXT NOT NULL,
        "updatedAt" TEXT NOT NULL,
        "deletedAt" TEXT,
        "ownerId" TEXT NOT NULL,
        "createdBy" TEXT NOT NULL
      )`,
      `CREATE TABLE workout_set_accessory (
        "workoutSetId" TEXT NOT NULL REFERENCES workout_sets("id") ON DELETE CASCADE,
        "accessoryId" TEXT NOT NULL REFERENCES accessory("id") ON DELETE CASCADE,
        "createdAt" TEXT NOT NULL,
        PRIMARY KEY ("workoutSetId", "accessoryId")
      )`,
      `CREATE TABLE exercise_accessory (
        "exerciseId" TEXT NOT NULL REFERENCES exercises("id") ON DELETE CASCADE,
        "accessoryId" TEXT NOT NULL REFERENCES accessory("id") ON DELETE CASCADE,
        "order" INTEGER NOT NULL,
        "updatedAt" TEXT NOT NULL,
        PRIMARY KEY ("exerciseId", "accessoryId")
      )`,
      `CREATE INDEX idx_workout_set_accessory_accessory ON workout_set_accessory("accessoryId")`,
      applySeedV6,
    ],
  },
  {
    version: 7,
    up: [`ALTER TABLE workout_exercises ADD COLUMN "note" TEXT`, mergePlannedNotesV7],
  },
  { version: 8, up: MIGRATION_V8_STEPS },
  { version: 9, up: MIGRATION_V9_STEPS },
  { version: 10, up: MIGRATION_V10_STEPS },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]?.version ?? 0;

/**
 * Brings the database to the latest schema. The applied version is tracked with
 * `PRAGMA user_version` (transactional in SQLite, so a failed migration leaves it untouched).
 * Safe to call on every app start. Throws if the database is newer than this code.
 */
export async function runMigrations(
  db: SqlDriver,
  migrations: Migration[] = MIGRATIONS,
): Promise<number> {
  // Not a no-op in SQLite: it must be set per connection and cannot change inside a transaction.
  await db.exec('PRAGMA foreign_keys = ON');
  const row = await db.first<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  const latest = migrations[migrations.length - 1]?.version ?? 0;
  if (current > latest) {
    throw new Error(`database schema v${current} is newer than supported v${latest}`);
  }
  for (const migration of migrations) {
    if (migration.version <= current) continue;
    await db.transaction(async () => {
      for (const step of migration.up) {
        if (typeof step === 'string') await db.run(step);
        else await step(db);
      }
      // PRAGMA does not accept bound parameters; version is a trusted integer.
      await db.exec(`PRAGMA user_version = ${Math.trunc(migration.version)}`);
    });
  }
  return latest;
}
