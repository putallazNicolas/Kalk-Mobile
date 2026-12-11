import {
  FREE_WORKOUTS_WITHOUT_ACCOUNT,
  LOCAL_USER_ID,
  type Hlc,
  type ID,
  type SyncBootstrapResponse,
  type SyncChange,
  type SyncEntity,
  type SyncPulledChange,
} from '../contracts';
import { buildSeedExercises } from '../memory';
import { buildSeedAccessories } from '../seed';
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
  WORKOUTS_SYNC,
  WORKOUT_COMMENTS,
  WORKOUT_EXERCISES,
  WORKOUT_GROUPS,
  WORKOUT_SETS,
  WORKOUT_SET_ACCESSORIES,
  fromRow,
  insertRow,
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
  /** Workouts started while there was no account (drives `registroRequerido`). */
  workoutsWithoutAccount: number;
  /** A bootstrap download in progress; absent when none (V2 stage 3). */
  bootstrap?: BootstrapProgress;
  /** Started the 4th workout offline: ask for the account at the next opening with signal. */
  pendingAccountGate: boolean;
  /** The welcome (A1) was answered once. */
  welcomeSeen: boolean;
  /** The first login joined the phone's workouts with the account's, until acknowledged. */
  merged?: MergedCounts;
  /** First upload in progress: the workouts to upload at login. Absent when none. */
  firstUploadTotal?: number;
  /** Workouts the phone had at login, until the first sync ends (for `merged`). */
  loginPhoneWorkouts?: number;
  /** The account's workouts as the bootstrap reported them, until the first sync ends. */
  loginAccountWorkouts?: number;
}

export interface MergedCounts {
  phoneWorkouts: number;
  accountWorkouts: number;
}

/** Where an interrupted bootstrap resumes. */
export interface BootstrapProgress {
  /** The `since` the first page fixed: the incremental pull starts here once the bootstrap ends. */
  since: number;
  /** Cursor of the next page. */
  cursor?: string;
  /** Workouts received so far (complete or digest) of `total`. */
  received: number;
  total: number;
}

export type SyncStatePatch = Partial<
  Omit<
    SyncState,
    | 'deviceId'
    | 'bootstrap'
    | 'merged'
    | 'firstUploadTotal'
    | 'loginPhoneWorkouts'
    | 'loginAccountWorkouts'
  >
> & {
  bootstrap?: BootstrapProgress | null;
  merged?: MergedCounts | null;
  firstUploadTotal?: number | null;
  loginPhoneWorkouts?: number | null;
  loginAccountWorkouts?: number | null;
};

export interface ApplyResult {
  /** Rows written or deleted locally. */
  applied: number;
  /** Rows kept because the local version is newer or the same (last write wins). */
  skipped: number;
  /** Rows that could not be written (malformed payload); the rest of the batch goes on. */
  invalid: number;
  /**
   * Workouts only in the account (Workout.onlyInAccount) that this batch brought a child row of.
   * The row is not written (the workout is not complete): download the workout.
   */
  touchedOnlyInAccount: ID[];
}

export type WorkoutLocalState = 'missing' | 'onlyInAccount' | 'complete';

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
   * V3: the server refused a push as read-only and sent its row (`current`). Writes it over the
   * local one whatever the stamps say (the server is the writer), with no echo, drops the pending
   * entry of that row and keeps the server's stamp as the row's last seen version.
   */
  restoreFromServer(change: SyncChange): Promise<void>;
  /**
   * First login: every row owned by "local-user" (owner, creator, author) becomes owned by the
   * account, without queuing it again, and the id is stored in `sync_state`.
   */
  assignAccount(accountId: string): Promise<void>;
  /**
   * One page of a bootstrap, in one transaction: applies its rows like `applyRemote` (no outbox),
   * stores the digests and marks as only in the account each workout that came with a digest
   * unless the phone already has it complete, and records the progress (cursor, received, total).
   * The last page ends the bootstrap and sets the pull cursor to the page's `since`.
   */
  applyBootstrap(page: SyncBootstrapResponse): Promise<ApplyResult>;
  /**
   * Applies the rows of one downloaded workout (every one, even of a workout marked as only in the
   * account) and then clears the mark and the digest: the workout is complete and editable.
   */
  applyWorkoutDownload(workoutId: ID, changes: SyncPulledChange[]): Promise<ApplyResult>;
  workoutLocalState(workoutId: ID): Promise<WorkoutLocalState>;
  /**
   * For «N de M entrenos» (first upload): the workouts on the phone with their rows (not the ones
   * only in the account) and how many of them still have a pending row (the workout's own, an
   * exercise, group, set or accessory link).
   */
  workoutUploadCounts(): Promise<{ total: number; pending: number }>;
  /**
   * Back to a fresh install: the catalog seed only, no digests, outbox, row stamps or sync state
   * (the device id, the HLC and the per-device `hintsSeen` stay), no account, and the free-workout
   * counter used up (the next workout asks for an account).
   */
  wipeLocalData(): Promise<void>;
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
  workout: [erase(WORKOUTS_SYNC), ['id']],
  workoutExercise: [erase(WORKOUT_EXERCISES), ['id']],
  workoutGroup: [erase(WORKOUT_GROUPS), ['id']],
  workoutSet: [erase(WORKOUT_SETS), ['id']],
  accessory: [erase(ACCESSORIES), ['id']],
  workoutSetAccessory: [erase(WORKOUT_SET_ACCESSORIES), ['workoutSetId', 'accessoryId']],
  exerciseAccessory: [erase(EXERCISE_ACCESSORIES), ['exerciseId', 'accessoryId']],
  workoutComment: [erase(WORKOUT_COMMENTS), ['id']],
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

/** Entities that belong to one workout (their rows are only complete once it is downloaded). */
const WORKOUT_CHILDREN: ReadonlySet<SyncEntity> = new Set<SyncEntity>([
  'workoutExercise',
  'workoutGroup',
  'workoutSet',
  'workoutSetAccessory',
]);

const bootstrapColumns = (
  progress: BootstrapProgress | null,
): [string, string | number | null][] => [
  ['bootstrapSince', progress?.since ?? null],
  ['bootstrapCursor', progress?.cursor ?? null],
  ['bootstrapReceived', progress?.received ?? 0],
  ['bootstrapTotal', progress?.total ?? 0],
];

export function createSyncStore(db: SqlDriver, now: () => Date = () => new Date()): SyncStore {
  const getState = async (): Promise<SyncState> => {
    const row = await db.first<{
      deviceId: string;
      accountId: string;
      since: number;
      lastBackupAt: string | null;
      lastHlc: string | null;
      workoutsWithoutAccount: number;
      bootstrapCursor: string | null;
      bootstrapSince: number | null;
      bootstrapReceived: number;
      bootstrapTotal: number;
      pendingAccountGate: number;
      welcomeSeen: number;
      mergedPhoneWorkouts: number | null;
      mergedAccountWorkouts: number | null;
      firstUploadTotal: number | null;
      loginPhoneWorkouts: number | null;
      loginAccountWorkouts: number | null;
    }>('SELECT * FROM sync_state WHERE "id" = 1');
    if (!row) throw new Error('sync_state is missing: the database is not on schema v10');
    return {
      deviceId: row.deviceId,
      accountId: row.accountId,
      since: row.since,
      ...(row.lastBackupAt === null ? {} : { lastBackupAt: row.lastBackupAt }),
      ...(row.lastHlc === null ? {} : { lastHlc: row.lastHlc }),
      workoutsWithoutAccount: row.workoutsWithoutAccount,
      ...(row.firstUploadTotal === null ? {} : { firstUploadTotal: row.firstUploadTotal }),
      ...(row.loginPhoneWorkouts === null ? {} : { loginPhoneWorkouts: row.loginPhoneWorkouts }),
      ...(row.loginAccountWorkouts === null
        ? {}
        : { loginAccountWorkouts: row.loginAccountWorkouts }),
      pendingAccountGate: row.pendingAccountGate === 1,
      welcomeSeen: row.welcomeSeen === 1,
      ...(row.mergedPhoneWorkouts === null || row.mergedAccountWorkouts === null
        ? {}
        : {
            merged: {
              phoneWorkouts: row.mergedPhoneWorkouts,
              accountWorkouts: row.mergedAccountWorkouts,
            },
          }),
      ...(row.bootstrapSince === null
        ? {}
        : {
            bootstrap: {
              since: row.bootstrapSince,
              ...(row.bootstrapCursor === null ? {} : { cursor: row.bootstrapCursor }),
              received: row.bootstrapReceived,
              total: row.bootstrapTotal,
            },
          }),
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

  const isOnlyInAccount = async (workoutId: ID): Promise<boolean> =>
    (await db.first('SELECT 1 AS one FROM workouts WHERE "id" = ? AND "onlyInAccount" = 1', [
      workoutId,
    ])) !== null;

  /**
   * Writes the changes that are newer than the local version (the caller owns the transaction, the
   * foreign keys and the applying flag). With `guardMarked`, a child row of a workout that is only
   * in the account is not written and the workout is reported instead: it comes complete by
   * download.
   */
  const applyChanges = async (
    changes: SyncChange[],
    result: ApplyResult,
    guardMarked: boolean,
  ): Promise<void> => {
    const { deviceId } = await getState();
    for (const change of changes) {
      if (guardMarked && WORKOUT_CHILDREN.has(change.entity)) {
        const workoutId =
          change.workoutId ?? (await workoutIdOf(change.entity, change.id, change.payload));
        if (workoutId !== undefined && (await isOnlyInAccount(workoutId))) {
          if (!result.touchedOnlyInAccount.includes(workoutId)) {
            result.touchedOnlyInAccount.push(workoutId);
          }
          result.skipped += 1;
          continue;
        }
      }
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
      if (
        change.entity === 'workout' &&
        (change.payload === null || typeof change.payload.deletedAt === 'string')
      ) {
        await db.run('DELETE FROM workout_digests WHERE "workoutId" = ?', [change.id]);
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
  };

  /**
   * Rows come in any order and across pages (a child can arrive before its parent): foreign keys
   * are off while applying, the triggers are off too (no echo). Every cascaded delete already
   * travels as its own tombstone.
   */
  const applyInTransaction = async (
    body: (result: ApplyResult) => Promise<void>,
  ): Promise<ApplyResult> => {
    const result: ApplyResult = { applied: 0, skipped: 0, invalid: 0, touchedOnlyInAccount: [] };
    await db.exec('PRAGMA foreign_keys = OFF');
    try {
      await inTransaction(db, async () => {
        await setApplying(true);
        try {
          await body(result);
        } finally {
          await setApplying(false);
        }
      });
    } finally {
      await db.exec('PRAGMA foreign_keys = ON');
    }
    return result;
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
      if (patch.bootstrap !== undefined) columns.push(...bootstrapColumns(patch.bootstrap));
      if (patch.pendingAccountGate !== undefined) {
        columns.push(['pendingAccountGate', patch.pendingAccountGate ? 1 : 0]);
      }
      for (const key of [
        'firstUploadTotal',
        'loginPhoneWorkouts',
        'loginAccountWorkouts',
      ] as const) {
        if (patch[key] !== undefined) columns.push([key, patch[key] ?? null]);
      }
      if (patch.welcomeSeen !== undefined) columns.push(['welcomeSeen', patch.welcomeSeen ? 1 : 0]);
      if (patch.merged !== undefined) {
        columns.push(['mergedPhoneWorkouts', patch.merged?.phoneWorkouts ?? null]);
        columns.push(['mergedAccountWorkouts', patch.merged?.accountWorkouts ?? null]);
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
      if (changes.length === 0) {
        return { applied: 0, skipped: 0, invalid: 0, touchedOnlyInAccount: [] };
      }
      return applyInTransaction(async (result) => {
        await applyChanges(changes, result, true);
      });
    },

    async restoreFromServer(change) {
      await applyInTransaction(async () => {
        await writeRemote(change);
        await db.run('DELETE FROM sync_outbox WHERE "entity" = ? AND "id" = ?', [
          change.entity,
          change.id,
        ]);
        await db.run(
          `INSERT INTO sync_row_hlc ("entity", "id", "hlc") VALUES (?, ?, ?)
           ON CONFLICT("entity", "id") DO UPDATE SET "hlc" = excluded."hlc"`,
          [change.entity, change.id, change.updatedAt],
        );
      });
    },

    async applyBootstrap(page) {
      return applyInTransaction(async (result) => {
        await applyChanges(page.changes, result, true);
        for (const digest of page.digests) {
          const local = await db.first<{ rows: number }>(
            `SELECT (SELECT COUNT(*) FROM workout_exercises WHERE "workoutId" = w."id") AS rows
               FROM workouts w WHERE w."id" = ? AND w."deletedAt" IS NULL`,
            [digest.workoutId],
          );
          // Nothing to mark when the phone does not have the workout or has it complete already.
          if (local === null || local.rows > 0) continue;
          await db.run('UPDATE workouts SET "onlyInAccount" = 1 WHERE "id" = ?', [
            digest.workoutId,
          ]);
          await db.run(
            `INSERT INTO workout_digests ("workoutId", "digest") VALUES (?, ?)
             ON CONFLICT("workoutId") DO UPDATE SET "digest" = excluded."digest"`,
            [digest.workoutId, JSON.stringify(digest)],
          );
        }
        const state = await getState();
        const received =
          (state.bootstrap?.received ?? 0) +
          page.changes.filter((c) => c.entity === 'workout').length;
        if (page.hasMore) {
          const next: BootstrapProgress = {
            since: page.since,
            ...(page.cursor === undefined ? {} : { cursor: page.cursor }),
            received,
            total: page.totalWorkouts,
          };
          await db.run(
            `UPDATE sync_state SET ${bootstrapColumns(next)
              .map(([c]) => `"${c}" = ?`)
              .join(', ')} WHERE "id" = 1`,
            bootstrapColumns(next).map(([, v]) => v),
          );
        } else {
          await db.run(
            `UPDATE sync_state SET "since" = ?, ${bootstrapColumns(null)
              .map(([c]) => `"${c}" = ?`)
              .join(', ')} WHERE "id" = 1`,
            [page.since, ...bootstrapColumns(null).map(([, v]) => v)],
          );
        }
      });
    },

    async applyWorkoutDownload(workoutId, changes) {
      return applyInTransaction(async (result) => {
        await applyChanges(changes, result, false);
        await db.run('UPDATE workouts SET "onlyInAccount" = NULL WHERE "id" = ?', [workoutId]);
        await db.run('DELETE FROM workout_digests WHERE "workoutId" = ?', [workoutId]);
      });
    },

    async workoutLocalState(workoutId) {
      const row = await db.first<{ onlyInAccount: number }>(
        'SELECT "onlyInAccount" FROM workouts WHERE "id" = ?',
        [workoutId],
      );
      if (row === null) return 'missing';
      return row.onlyInAccount === 1 ? 'onlyInAccount' : 'complete';
    },

    async workoutUploadCounts() {
      const row = await db.first<{ total: number; pending: number }>(
        `SELECT COUNT(*) AS total,
                COALESCE(SUM(CASE WHEN
                  EXISTS (SELECT 1 FROM sync_outbox o WHERE o."entity" = 'workout' AND o."id" = w."id")
                  OR EXISTS (SELECT 1 FROM sync_outbox o JOIN workout_exercises we ON we."id" = o."id"
                             WHERE o."entity" = 'workoutExercise' AND we."workoutId" = w."id")
                  OR EXISTS (SELECT 1 FROM sync_outbox o JOIN workout_groups g ON g."id" = o."id"
                             WHERE o."entity" = 'workoutGroup' AND g."workoutId" = w."id")
                  OR EXISTS (SELECT 1 FROM sync_outbox o JOIN workout_sets s ON s."id" = o."id"
                             JOIN workout_exercises we ON we."id" = s."workoutExerciseId"
                             WHERE o."entity" = 'workoutSet' AND we."workoutId" = w."id")
                  OR EXISTS (SELECT 1 FROM sync_outbox o
                             JOIN workout_sets s ON s."id" = substr(o."id", 1, instr(o."id", ':') - 1)
                             JOIN workout_exercises we ON we."id" = s."workoutExerciseId"
                             WHERE o."entity" = 'workoutSetAccessory' AND we."workoutId" = w."id")
                THEN 1 ELSE 0 END), 0) AS pending
           FROM workouts w WHERE w."deletedAt" IS NULL AND w."onlyInAccount" IS NOT 1`,
      );
      return { total: row?.total ?? 0, pending: row?.pending ?? 0 };
    },

    async wipeLocalData() {
      await db.exec('PRAGMA foreign_keys = OFF');
      try {
        await inTransaction(db, async () => {
          await setApplying(true);
          try {
            for (const t of SYNCED_TABLES) {
              if (t.table === 'settings') {
                await db.run(`DELETE FROM settings WHERE "key" <> 'hintsSeen'`);
              } else {
                await db.run(`DELETE FROM ${t.table}`);
              }
            }
            await db.run('DELETE FROM workout_digests');
            await db.run('DELETE FROM sync_outbox');
            await db.run('DELETE FROM sync_row_hlc');
            const at = now().toISOString();
            for (const exercise of buildSeedExercises(at)) {
              await insertRow(db, EXERCISES, exercise, { orIgnore: true });
            }
            for (const accessory of buildSeedAccessories(at)) {
              await insertRow(db, ACCESSORIES, accessory, { orIgnore: true });
            }
          } finally {
            await setApplying(false);
          }
          await db.run(
            `UPDATE sync_state SET "accountId" = '', "since" = 0, "lastBackupAt" = NULL,
               "workoutsWithoutAccount" = ?, "pendingAccountGate" = 0, "welcomeSeen" = 0,
               "mergedPhoneWorkouts" = NULL, "mergedAccountWorkouts" = NULL,
               "firstUploadTotal" = NULL, "loginPhoneWorkouts" = NULL, "loginAccountWorkouts" = NULL,
               ${bootstrapColumns(null)
                 .map(([c]) => `"${c}" = ?`)
                 .join(', ')}
             WHERE "id" = 1`,
            [FREE_WORKOUTS_WITHOUT_ACCOUNT, ...bootstrapColumns(null).map(([, v]) => v)],
          );
        });
      } finally {
        await db.exec('PRAGMA foreign_keys = ON');
      }
    },

    async assignAccount(accountId) {
      await inTransaction(db, async () => {
        await setApplying(true);
        try {
          for (const [table, column] of [
            ['exercises', 'ownerId'],
            ['exercises', 'createdBy'],
            ['exercises', 'authorId'],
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
