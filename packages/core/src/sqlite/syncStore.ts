import { LOCAL_USER_ID, type Hlc, type ID, type SyncChange, type SyncEntity } from '../contracts';
import { compareHlc, formatHlc, nextHlc } from '../sync/hlc';
import { inTransaction, type SqlDriver } from './driver';
import { SYNCED_TABLES, type SyncedTable } from './migrationV8';
import {
  ACCESSORIES,
  EXERCISES,
  EXERCISE_ACCESSORIES,
  PLANNED_EXERCISES,
  PLANNED_GROUPS,
  ROUTINES,
  ROUTINE_DAYS,
  ROUTINE_WEEKS,
  WORKOUTS,
  WORKOUT_EXERCISES,
  WORKOUT_GROUPS,
  WORKOUT_SETS,
  WORKOUT_SET_ACCESSORIES,
  fromRow,
  upsertRow,
  type TableSpec,
} from './tables';

/** The phone's sync bookkeeping (one row, `sync_state`). */
export interface SyncState {
  /** Generated once when the database is migrated; never changes. */
  deviceId: string;
  /** Empty until the first login. */
  accountId: string;
  /** Pull cursor: the last serverSeq applied. */
  since: number;
  lastBackupAt?: string;
  /** Last HLC given to a local change. */
  lastHlc?: Hlc;
  /** Finished workouts while there was no account (drives `registroRequerido`). */
  workoutsWithoutAccount: number;
}

export type SyncStatePatch = Partial<Omit<SyncState, 'deviceId'>>;

export interface ApplyResult {
  /** Rows written or deleted locally. */
  applied: number;
  /** Rows kept because the local version is newer or the same (last write wins). */
  skipped: number;
  /** Rows that could not be written (malformed payload); the rest of the batch goes on. */
  invalid: number;
}

/**
 * Local side of sync (docs/V2-PLAN.md §5, §7, §8). The engine (next PR) talks to the API and uses
 * only this. Never throws on a lost race: every method is safe to repeat.
 */
export interface SyncStore {
  getState(): Promise<SyncState>;
  updateState(patch: SyncStatePatch): Promise<SyncState>;
  /** Rows waiting in the outbox. */
  pendingCount(): Promise<number>;
  /**
   * The oldest `limit` pending rows as changes: the row's fields as `payload`, or a tombstone
   * (`payload: null`, `deletedAt` = when it was deleted) when the row is gone. Stamps unstamped
   * rows with the next HLC (`serverTimeMs` = the last `serverTime` seen, to correct a slow clock)
   * and keeps the stamp, so reading again returns the same changes. `workoutId` is filled on
   * "workout" and on WORKOUT_SCOPED_ENTITIES (a tombstone whose parent is gone omits it); a local
   * `onlyInAccount` mark never travels. Owner fields still
   * "local-user" are sent as the account id once there is one.
   */
  readPending(limit: number, serverTimeMs?: number): Promise<SyncChange[]>;
  /**
   * Takes changes out of the outbox once the server answered for them (accepted, stale or
   * rejected alike) and remembers their stamps. A row edited again meanwhile stays pending.
   */
  markSent(changes: SyncChange[]): Promise<void>;
  /**
   * Applies pulled changes with the triggers and foreign keys off (no echo, any order), in one
   * transaction: a row is written
   * (or deleted for a tombstone) only when the incoming stamp is newer than the local one,
   * comparing HLC strings; a pending local edit counts with its own stamp.
   */
  applyRemote(changes: SyncChange[]): Promise<ApplyResult>;
  /**
   * First login: every row owned by "local-user" (owner, creator, author) becomes owned by the
   * account, without queuing it again, and the id is stored in `sync_state`.
   */
  assignAccount(accountId: string): Promise<void>;
}

/** Table spec and key columns of every entity stored as plain rows (settings are key/value). */
const erase = <T extends object>(spec: TableSpec<T>): TableSpec<object> =>
  spec as unknown as TableSpec<object>;

const SPECS: Record<Exclude<SyncEntity, 'setting'>, [TableSpec<object>, readonly string[]]> = {
  exercise: [erase(EXERCISES), ['id']],
  routine: [erase(ROUTINES), ['id']],
  routineWeek: [erase(ROUTINE_WEEKS), ['id']],
  routineDay: [erase(ROUTINE_DAYS), ['id']],
  plannedExercise: [erase(PLANNED_EXERCISES), ['id']],
  plannedGroup: [erase(PLANNED_GROUPS), ['id']],
  workout: [erase(WORKOUTS), ['id']],
  workoutExercise: [erase(WORKOUT_EXERCISES), ['id']],
  workoutGroup: [erase(WORKOUT_GROUPS), ['id']],
  workoutSet: [erase(WORKOUT_SETS), ['id']],
  accessory: [erase(ACCESSORIES), ['id']],
  workoutSetAccessory: [erase(WORKOUT_SET_ACCESSORIES), ['workoutSetId', 'accessoryId']],
  exerciseAccessory: [erase(EXERCISE_ACCESSORIES), ['exerciseId', 'accessoryId']],
};

const tableOf = (entity: SyncEntity): SyncedTable => {
  const table = SYNCED_TABLES.find((t) => t.entity === entity);
  if (!table) throw new Error(`unknown sync entity "${entity}"`);
  return table;
};

const OWNER_FIELDS = ['ownerId', 'createdBy', 'authorId'] as const;

interface OutboxRow {
  entity: SyncEntity;
  id: ID;
  changedAt: string;
  hlc: string | null;
}

export function createSyncStore(db: SqlDriver): SyncStore {
  const getState = async (): Promise<SyncState> => {
    const row = await db.first<{
      deviceId: string;
      accountId: string;
      since: number;
      lastBackupAt: string | null;
      lastHlc: string | null;
      workoutsWithoutAccount: number;
    }>('SELECT * FROM sync_state WHERE "id" = 1');
    if (!row) throw new Error('sync_state is missing: the database is not on schema v8');
    return {
      deviceId: row.deviceId,
      accountId: row.accountId,
      since: row.since,
      ...(row.lastBackupAt === null ? {} : { lastBackupAt: row.lastBackupAt }),
      ...(row.lastHlc === null ? {} : { lastHlc: row.lastHlc }),
      workoutsWithoutAccount: row.workoutsWithoutAccount,
    };
  };

  const setApplying = (on: boolean) =>
    db.run(`UPDATE sync_flags SET "value" = ? WHERE "key" = 'applying'`, [on ? 1 : 0]);

  const readPayload = async (
    entity: SyncEntity,
    id: ID,
  ): Promise<Record<string, unknown> | null> => {
    const table = tableOf(entity);
    const row = await db.first(`SELECT * FROM ${table.table} WHERE ${table.id(table.table)} = ?`, [
      id,
    ]);
    if (!row) return null;
    if (entity === 'setting') {
      return { key: row.key, value: JSON.parse(String(row.value)) as unknown };
    }
    return fromRow(SPECS[entity as Exclude<SyncEntity, 'setting'>][0], row) as Record<
      string,
      unknown
    >;
  };

  /** The stamp of the local version of a row, if there is one. */
  const localStamp = async (entity: SyncEntity, id: ID, deviceId: string): Promise<Hlc | null> => {
    const pending = await db.first<OutboxRow>(
      'SELECT * FROM sync_outbox WHERE "entity" = ? AND "id" = ?',
      [entity, id],
    );
    if (pending) return pending.hlc ?? formatHlc(Date.parse(pending.changedAt), 0, deviceId);
    const seen = await db.first<{ hlc: string }>(
      'SELECT "hlc" FROM sync_row_hlc WHERE "entity" = ? AND "id" = ?',
      [entity, id],
    );
    return seen?.hlc ?? null;
  };

  /**
   * The workout a history row belongs to (SyncChange.workoutId). A tombstone whose parent is gone
   * has none to give: the contract lets it omit it.
   */
  const workoutIdOf = async (
    entity: SyncEntity,
    id: ID,
    payload: Record<string, unknown> | null,
  ): Promise<ID | undefined> => {
    if (entity === 'workout') return id;
    if (payload === null) return undefined;
    const text = (value: unknown): string | undefined =>
      typeof value === 'string' ? value : undefined;
    let found: { workoutId: string } | null = null;
    if (entity === 'workoutExercise' || entity === 'workoutGroup') return text(payload.workoutId);
    if (entity === 'workoutSet') {
      found = await db.first<{ workoutId: string }>(
        'SELECT "workoutId" FROM workout_exercises WHERE "id" = ?',
        [text(payload.workoutExerciseId) ?? ''],
      );
    } else if (entity === 'workoutSetAccessory') {
      found = await db.first<{ workoutId: string }>(
        `SELECT we."workoutId" AS "workoutId" FROM workout_sets s
           JOIN workout_exercises we ON we."id" = s."workoutExerciseId" WHERE s."id" = ?`,
        [text(payload.workoutSetId) ?? ''],
      );
    }
    return found?.workoutId;
  };

  const writeRemote = async (change: SyncChange): Promise<void> => {
    const table = tableOf(change.entity);
    if (change.payload === null) {
      await db.run(`DELETE FROM ${table.table} WHERE ${table.id(table.table)} = ?`, [change.id]);
    } else if (change.entity === 'setting') {
      await db.run(
        `INSERT INTO settings ("key", "value") VALUES (?, ?)
         ON CONFLICT("key") DO UPDATE SET "value" = excluded."value"`,
        [String(change.payload.key ?? change.id), JSON.stringify(change.payload.value)],
      );
    } else {
      const [spec, keyCols] = SPECS[change.entity as Exclude<SyncEntity, 'setting'>];
      await upsertRow(db, spec, change.payload, keyCols);
    }
  };

  return {
    getState,

    async updateState(patch) {
      const columns: [string, string | number | null][] = [];
      if (patch.accountId !== undefined) columns.push(['accountId', patch.accountId]);
      if (patch.since !== undefined) columns.push(['since', patch.since]);
      if ('lastBackupAt' in patch) columns.push(['lastBackupAt', patch.lastBackupAt ?? null]);
      if ('lastHlc' in patch) columns.push(['lastHlc', patch.lastHlc ?? null]);
      if (patch.workoutsWithoutAccount !== undefined) {
        columns.push(['workoutsWithoutAccount', patch.workoutsWithoutAccount]);
      }
      if (columns.length > 0) {
        await db.run(
          `UPDATE sync_state SET ${columns.map(([c]) => `"${c}" = ?`).join(', ')} WHERE "id" = 1`,
          columns.map(([, v]) => v),
        );
      }
      return getState();
    },

    async pendingCount() {
      const row = await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM sync_outbox');
      return row?.n ?? 0;
    },

    async readPending(limit, serverTimeMs) {
      return inTransaction(db, async () => {
        const state = await getState();
        const rows = await db.all<OutboxRow>(
          'SELECT * FROM sync_outbox ORDER BY "changedAt", rowid LIMIT ?',
          [limit],
        );
        let lastHlc = state.lastHlc;
        const changes: SyncChange[] = [];
        for (const row of rows) {
          let stamp = row.hlc;
          if (stamp === null) {
            stamp = nextHlc(lastHlc, Date.parse(row.changedAt), serverTimeMs, state.deviceId);
            await db.run('UPDATE sync_outbox SET "hlc" = ? WHERE "entity" = ? AND "id" = ?', [
              stamp,
              row.entity,
              row.id,
            ]);
          }
          if (lastHlc === undefined || compareHlc(stamp, lastHlc) > 0) lastHlc = stamp;
          const payload = await readPayload(row.entity, row.id);
          if (payload !== null && state.accountId !== '') {
            for (const field of OWNER_FIELDS) {
              if (payload[field] === LOCAL_USER_ID) payload[field] = state.accountId;
            }
          }
          const deletedAt =
            payload === null
              ? row.changedAt
              : typeof payload.deletedAt === 'string'
                ? payload.deletedAt
                : null;
          if (payload !== null) delete payload.onlyInAccount; // local only, never travels
          const workoutId = await workoutIdOf(row.entity, row.id, payload);
          changes.push({
            entity: row.entity,
            id: row.id,
            updatedAt: stamp,
            deletedAt,
            payload,
            ...(workoutId !== undefined ? { workoutId } : {}),
          });
        }
        if (lastHlc !== state.lastHlc && lastHlc !== undefined) {
          await db.run('UPDATE sync_state SET "lastHlc" = ? WHERE "id" = 1', [lastHlc]);
        }
        return changes;
      });
    },

    async markSent(changes) {
      await inTransaction(db, async () => {
        for (const change of changes) {
          await db.run('DELETE FROM sync_outbox WHERE "entity" = ? AND "id" = ? AND "hlc" = ?', [
            change.entity,
            change.id,
            change.updatedAt,
          ]);
          await db.run(
            `INSERT INTO sync_row_hlc ("entity", "id", "hlc") VALUES (?, ?, ?)
             ON CONFLICT("entity", "id") DO UPDATE SET "hlc" = excluded."hlc"
             WHERE excluded."hlc" > sync_row_hlc."hlc"`,
            [change.entity, change.id, change.updatedAt],
          );
        }
      });
    },

    async applyRemote(changes) {
      const result: ApplyResult = { applied: 0, skipped: 0, invalid: 0 };
      if (changes.length === 0) return result;
      const { deviceId } = await getState();
      // Rows come in any order and across pages (a child can arrive before its parent): foreign
      // keys are off while applying. Every cascaded delete already travels as its own tombstone.
      await db.exec('PRAGMA foreign_keys = OFF');
      try {
        await inTransaction(db, async () => {
          await setApplying(true);
          try {
            for (const change of changes) {
              const local = await localStamp(change.entity, change.id, deviceId);
              if (local !== null && compareHlc(change.updatedAt, local) <= 0) {
                result.skipped += 1;
                continue;
              }
              try {
                await writeRemote(change);
              } catch {
                result.invalid += 1;
                continue;
              }
              await db.run('DELETE FROM sync_outbox WHERE "entity" = ? AND "id" = ?', [
                change.entity,
                change.id,
              ]);
              await db.run(
                `INSERT INTO sync_row_hlc ("entity", "id", "hlc") VALUES (?, ?, ?)
                 ON CONFLICT("entity", "id") DO UPDATE SET "hlc" = excluded."hlc"`,
                [change.entity, change.id, change.updatedAt],
              );
              result.applied += 1;
            }
          } finally {
            await setApplying(false);
          }
        });
      } finally {
        await db.exec('PRAGMA foreign_keys = ON');
      }
      return result;
    },

    async assignAccount(accountId) {
      await inTransaction(db, async () => {
        await setApplying(true);
        try {
          for (const [table, column] of [
            ['exercises', 'ownerId'],
            ['exercises', 'createdBy'],
            ['routines', 'ownerId'],
            ['routines', 'createdBy'],
            ['routines', 'authorId'],
            ['workouts', 'ownerId'],
            ['workouts', 'createdBy'],
            ['accessory', 'ownerId'],
            ['accessory', 'createdBy'],
          ] as const) {
            await db.run(`UPDATE ${table} SET "${column}" = ? WHERE "${column}" = ?`, [
              accountId,
              LOCAL_USER_ID,
            ]);
          }
        } finally {
          await setApplying(false);
        }
        await db.run('UPDATE sync_state SET "accountId" = ? WHERE "id" = 1', [accountId]);
      });
    },
  };
}
