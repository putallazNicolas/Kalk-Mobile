import type { SyncEntity } from '../contracts';
import { newId } from '../utils';
import type { SqlDriver } from './driver';
import type { MigrationStep } from './migrations';

/**
 * v8 (V2 stage 1, docs/V2-PLAN.md §7): local sync support. Nothing visible changes.
 *
 * - `routines.authorId` (= ownerId) and the Program -> Week -> Day level: `routine_weeks` with one
 *   week (order 0) per routine and `routine_days.weekId`.
 * - `sync_outbox`: one pending row per (entity, id), filled by AFTER INSERT/UPDATE/DELETE triggers on
 *   every table mapped to a `SyncEntity`, so no repository changes to mark pendings. Physical
 *   deletes are read back as tombstones (the row is gone). `hlc` is the stamp given when the
 *   change is read for the first time (reset to NULL by the next local edit).
 * - `sync_row_hlc`: the stamp of the last version of each row seen (pushed or pulled), the other
 *   side of the per-row last-write-wins comparison.
 * - `sync_flags`: `applying` = 1 switches the triggers off while pulled changes are written.
 * - `sync_state`: single row (deviceId, accountId, since, lastBackupAt, lastHlc, workouts finished
 *   without account).
 * Rows that already exist enter the outbox once (so the first login uploads them), except catalog
 * rows nobody edited: every phone seeds the same ids.
 */

export interface SyncedTable {
  table: string;
  entity: SyncEntity;
  /** SQL expression of the sync id, given the row alias (`NEW`, `OLD` or a table alias). */
  id: (row: string) => string;
  /** Rows worth syncing (undefined = all), given the row alias. */
  when?: (row: string) => string;
  /** Catalog tables: an edited row travels even when it did not pass `when` on insert. */
  updatesAlways?: boolean;
}

/** Catalog rows nobody edited are the same on every phone and stay out of the outbox. */
const syncedExercise = (r: string): string =>
  `(${r}."isCustom" = 1 OR ${r}."id" NOT LIKE 'seed-%' OR ${r}."updatedAt" <> ${r}."createdAt")`;
const syncedAccessory = (r: string): string =>
  `(${r}."seedKey" IS NULL OR ${r}."updatedAt" <> ${r}."createdAt")`;
/** `hintsSeen` is per device. */
const syncedSetting = (r: string): string => `${r}."key" <> 'hintsSeen'`;

const own = (r: string): string => `${r}."id"`;

/** The tables v8 put triggers on (the migration is frozen: later tables get their own step). */
export const SYNCED_TABLES_V8: readonly SyncedTable[] = [
  { table: 'exercises', entity: 'exercise', id: own, when: syncedExercise, updatesAlways: true },
  { table: 'routines', entity: 'routine', id: own },
  { table: 'routine_weeks', entity: 'routineWeek', id: own },
  { table: 'routine_days', entity: 'routineDay', id: own },
  { table: 'planned_exercises', entity: 'plannedExercise', id: own },
  { table: 'planned_groups', entity: 'plannedGroup', id: own },
  { table: 'workouts', entity: 'workout', id: own },
  { table: 'workout_exercises', entity: 'workoutExercise', id: own },
  { table: 'workout_groups', entity: 'workoutGroup', id: own },
  { table: 'workout_sets', entity: 'workoutSet', id: own },
  { table: 'accessory', entity: 'accessory', id: own, when: syncedAccessory, updatesAlways: true },
  {
    table: 'workout_set_accessory',
    entity: 'workoutSetAccessory',
    id: (r) => `${r}."workoutSetId" || ':' || ${r}."accessoryId"`,
  },
  {
    table: 'exercise_accessory',
    entity: 'exerciseAccessory',
    id: (r) => `${r}."exerciseId" || ':' || ${r}."accessoryId"`,
  },
  { table: 'settings', entity: 'setting', id: (r) => `${r}."key"`, when: syncedSetting },
];

/** V3 (v10): a coach's comment; the student's only write is `readAt`. */
export const SYNCED_TABLE_COMMENTS: SyncedTable = {
  table: 'workout_comments',
  entity: 'workoutComment',
  id: own,
};

/** Every table mapped to a sync entity today. */
export const SYNCED_TABLES: readonly SyncedTable[] = [...SYNCED_TABLES_V8, SYNCED_TABLE_COMMENTS];

const NOW_SQL = `strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`;
const NOT_APPLYING = `(SELECT "value" FROM sync_flags WHERE "key" = 'applying') = 0`;

export function triggerSql(t: SyncedTable): string[] {
  const events = [
    ['ai', 'INSERT', 'NEW'],
    ['au', 'UPDATE', 'NEW'],
    ['ad', 'DELETE', 'OLD'],
  ] as const;
  return events.map(([suffix, event, row]) => {
    const filter = (event === 'UPDATE' && t.updatesAlways) || !t.when ? '' : ` AND ${t.when(row)}`;
    return `CREATE TRIGGER sync_${t.table}_${suffix} AFTER ${event} ON ${t.table}
      WHEN ${NOT_APPLYING}${filter}
      BEGIN
        INSERT INTO sync_outbox ("entity", "id", "changedAt")
        VALUES ('${t.entity}', ${t.id(row)}, ${NOW_SQL})
        ON CONFLICT("entity", "id") DO UPDATE SET "changedAt" = excluded."changedAt", "hlc" = NULL;
      END`;
  });
}

async function backfillWeeks(db: SqlDriver): Promise<void> {
  const routines = await db.all<{ id: string }>('SELECT "id" FROM routines ORDER BY rowid');
  for (const routine of routines) {
    const weekId = newId();
    await db.run(`INSERT INTO routine_weeks ("id","routineId","order") VALUES (?,?,0)`, [
      weekId,
      routine.id,
    ]);
    await db.run('UPDATE routine_days SET "weekId" = ? WHERE "routineId" = ?', [
      weekId,
      routine.id,
    ]);
  }
}

async function createSyncState(db: SqlDriver): Promise<void> {
  const finished = await db.first<{ n: number }>(
    `SELECT COUNT(*) AS n FROM workouts WHERE "finishedAt" IS NOT NULL AND "deletedAt" IS NULL`,
  );
  await db.run(`INSERT INTO sync_state ("id","deviceId","workoutsWithoutAccount") VALUES (1,?,?)`, [
    newId(),
    finished?.n ?? 0,
  ]);
}

async function enqueueExistingRows(db: SqlDriver): Promise<void> {
  const at = new Date().toISOString();
  for (const t of SYNCED_TABLES_V8) {
    const where = t.when ? `WHERE ${t.when('t')}` : '';
    await db.run(
      `INSERT OR IGNORE INTO sync_outbox ("entity","id","changedAt")
       SELECT '${t.entity}', ${t.id('t')}, ? FROM ${t.table} t ${where}`,
      [at],
    );
  }
}

export const MIGRATION_V8_STEPS: MigrationStep[] = [
  `ALTER TABLE routines ADD COLUMN "authorId" TEXT`,
  `UPDATE routines SET "authorId" = "ownerId"`,
  `CREATE TABLE routine_weeks (
    "id" TEXT PRIMARY KEY NOT NULL,
    "routineId" TEXT NOT NULL REFERENCES routines("id") ON DELETE CASCADE,
    "order" INTEGER NOT NULL,
    "name" TEXT
  )`,
  `CREATE INDEX idx_routine_weeks_routine ON routine_weeks("routineId", "order")`,
  `ALTER TABLE routine_days ADD COLUMN "weekId" TEXT`,
  backfillWeeks,
  `CREATE TABLE sync_outbox (
    "entity" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "changedAt" TEXT NOT NULL,
    "hlc" TEXT,
    PRIMARY KEY ("entity", "id")
  )`,
  `CREATE INDEX idx_sync_outbox_changed ON sync_outbox("changedAt")`,
  `CREATE TABLE sync_row_hlc (
    "entity" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "hlc" TEXT NOT NULL,
    PRIMARY KEY ("entity", "id")
  )`,
  `CREATE TABLE sync_flags ("key" TEXT PRIMARY KEY NOT NULL, "value" INTEGER NOT NULL)`,
  `INSERT INTO sync_flags ("key", "value") VALUES ('applying', 0)`,
  `CREATE TABLE sync_state (
    "id" INTEGER PRIMARY KEY NOT NULL CHECK ("id" = 1),
    "deviceId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL DEFAULT '',
    "since" INTEGER NOT NULL DEFAULT 0,
    "lastBackupAt" TEXT,
    "lastHlc" TEXT,
    "workoutsWithoutAccount" INTEGER NOT NULL DEFAULT 0
  )`,
  createSyncState,
  ...SYNCED_TABLES_V8.flatMap(triggerSql),
  enqueueExistingRows,
];
