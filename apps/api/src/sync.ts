import {
  HLC_MAX_DRIFT_MS,
  SYNC_ENTITIES,
  SYNC_PULL_MAX_LIMIT,
  SYNC_PUSH_MAX_CHANGES,
  WORKOUT_SCOPED_ENTITIES,
  OWNER_WRITABLE_FIELDS,
  type ApiErrorCode,
  type SyncEntity,
  type SyncPullResponse,
  type SyncPushResponse,
  type SyncPushResult,
} from '@gym/core';
import { Hono } from 'hono';
import { requireAuth, type AppEnv, type AuthedUser, type Deps } from './auth';
import { registerBootstrapRoutes } from './bootstrap';
import { DIGEST_RECOMPUTE_BUDGET, markDirtyStatement, recomputeDirty } from './digests';
import { ROW_COLUMNS, rowToChange, type StoredRow } from './rows';

const ENTITIES: ReadonlySet<string> = new Set(SYNC_ENTITIES);
const SCOPED: ReadonlySet<string> = new Set(WORKOUT_SCOPED_ENTITIES);
/** UUIDs, derived composite ids ("<a>:<b>") and setting keys. */
const ID_RE = /^[A-Za-z0-9_.:-]{1,200}$/;
/** "<ISO UTC ms>#<counter, 4 digits>@<deviceId>" */
const HLC_RE = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)#(\d{4})@([^\s]{1,100})$/;
const MAX_DEVICE_ID_LENGTH = 100;
const MAX_PAYLOAD_BYTES = 256 * 1024;
/** Existing-row lookups per statement: 2 bound params each, D1 allows 100 per statement. */
const LOOKUP_CHUNK = 45;

/**
 * The single place that decides who may write a row. Today only its owner.
 * V3 (not built): a row's author may also write routines whose owner is somebody else; that rule
 * goes here, using `sync_rows.author_id`.
 */
export function canWrite(user: Pick<AuthedUser, 'id'>, row: { ownerId: string }): boolean {
  return row.ownerId === user.id;
}

interface ValidChange {
  entity: SyncEntity;
  id: string;
  updatedAt: string;
  deletedAt: string | null;
  payload: string | null;
  /** Set on "workout" and WORKOUT_SCOPED_ENTITIES; null on a scoped tombstone (the stored one stays). */
  workoutId: string | null;
}

/** Returns the clean change, or a short reason it is invalid. */
function validate(raw: unknown, nowMs: number): ValidChange | string {
  if (typeof raw !== 'object' || raw === null) return 'invalid_change';
  const c = raw as Record<string, unknown>;
  if (typeof c.entity !== 'string' || !ENTITIES.has(c.entity)) return 'unknown_entity';
  if (typeof c.id !== 'string' || !ID_RE.test(c.id)) return 'invalid_id';
  if (typeof c.updatedAt !== 'string') return 'invalid_stamp';
  const m = HLC_RE.exec(c.updatedAt);
  if (!m?.[1] || !m[2] || !m[3]) return 'invalid_stamp';
  const stampMs = Date.parse(m[1]);
  if (Number.isNaN(stampMs)) return 'invalid_stamp';
  let updatedAt = c.updatedAt;
  if (stampMs > nowMs + HLC_MAX_DRIFT_MS) {
    // A clock running far ahead would win every conflict: clamp to the server clock, keep counter and device.
    updatedAt = `${new Date(nowMs).toISOString()}#${m[2]}@${m[3]}`;
  }
  let deletedAt: string | null = null;
  if (c.deletedAt !== null && c.deletedAt !== undefined) {
    if (typeof c.deletedAt !== 'string' || Number.isNaN(Date.parse(c.deletedAt))) {
      return 'invalid_deleted_at';
    }
    deletedAt = c.deletedAt;
  }
  let payload: string | null = null;
  if (deletedAt === null) {
    if (typeof c.payload !== 'object' || c.payload === null || Array.isArray(c.payload)) {
      return 'invalid_payload';
    }
    payload = JSON.stringify(c.payload);
    if (payload.length > MAX_PAYLOAD_BYTES) return 'payload_too_large';
  }

  // Which workout the row belongs to (history rows only; ignored on everything else).
  let workoutId: string | null = null;
  const given = c.workoutId;
  if (given !== undefined && given !== null && (typeof given !== 'string' || !ID_RE.test(given))) {
    return 'invalid_workout_id';
  }
  if (c.entity === 'workout') {
    if (typeof given === 'string' && given !== c.id) return 'invalid_workout_id';
    if (deletedAt === null && given === undefined) return 'missing_workout_id';
    workoutId = c.id;
  } else if (SCOPED.has(c.entity)) {
    if (typeof given === 'string') workoutId = given;
    else if (deletedAt === null) return 'missing_workout_id';
  }
  return { entity: c.entity as SyncEntity, id: c.id, updatedAt, deletedAt, payload, workoutId };
}

interface Existing {
  entity: string;
  id: string;
  owner_id: string;
  updated_at: string;
  server_seq: number;
  workout_id: string | null;
  author_id: string | null;
  payload: string | null;
  deleted_at: string | null;
}

type Json = Record<string, unknown>;

/** Content of a payload without absent/null keys and the stamp field, in a stable order. */
function comparable(payload: Json, ignore: readonly string[]): string {
  return JSON.stringify(
    Object.entries(payload)
      .filter(([k, v]) => v !== null && v !== undefined && !ignore.includes(k))
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
}

/**
 * A row somebody else wrote (author_id is not the owner): the owner may only change the fields in
 * OWNER_WRITABLE_FIELDS (docs/V3-PLAN.md section 2). Returns the payload to store (the stored one with
 * only those fields and the stamp taken from the push), or null when the change is not allowed.
 */
function ownerEdit(change: ValidChange, stored: Existing): string | null {
  const allowed = OWNER_WRITABLE_FIELDS[change.entity];
  if (!allowed || change.payload === null || stored.payload === null) return null;
  if (change.deletedAt !== null || stored.deleted_at !== null) return null;
  const pushed = JSON.parse(change.payload) as Json;
  const current = JSON.parse(stored.payload) as Json;
  const fixed = [...allowed, 'updatedAt'];
  if (comparable(pushed, fixed) !== comparable(current, fixed)) return null;
  const merged: Json = { ...current };
  for (const field of ['updatedAt', ...allowed]) {
    const value = pushed[field];
    if (value === null || value === undefined) delete merged[field];
    else merged[field] = value;
  }
  return JSON.stringify(merged);
}

function fail(status: 400, error: ApiErrorCode) {
  return Response.json({ error }, { status });
}

export function syncRoutes(deps: Deps): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  const clock = () => (deps.now ?? Date.now)();
  routes.use('/sync/*', requireAuth(deps));

  // POST /sync/push
  routes.post('/sync/push', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return fail(400, 'invalid_request');
    }
    const req = body as { deviceId?: unknown; changes?: unknown } | null;
    const deviceId = req?.deviceId;
    if (
      typeof deviceId !== 'string' ||
      deviceId === '' ||
      deviceId.length > MAX_DEVICE_ID_LENGTH ||
      !Array.isArray(req?.changes)
    ) {
      return fail(400, 'invalid_request');
    }
    const rawChanges: unknown[] = req.changes;
    if (rawChanges.length > SYNC_PUSH_MAX_CHANGES) return fail(400, 'too_many_changes');

    const nowMs = clock();
    const user = c.var.user;
    const db = c.env.DB;
    const results: (SyncPushResult | null)[] = rawChanges.map(() => null);
    const valid: { index: number; change: ValidChange }[] = [];
    rawChanges.forEach((raw, index) => {
      const checked = validate(raw, nowMs);
      if (typeof checked === 'string') {
        const r = raw as { entity?: unknown; id?: unknown } | null;
        results[index] = {
          entity: (typeof r?.entity === 'string' ? r.entity : '') as SyncEntity,
          id: typeof r?.id === 'string' ? r.id : '',
          status: 'rejected',
          reason: checked,
        };
      } else {
        valid.push({ index, change: checked });
      }
    });

    // One round trip to read what the server already has for these rows.
    const existing = new Map<string, Existing>();
    if (valid.length > 0) {
      const lookups = [];
      for (let i = 0; i < valid.length; i += LOOKUP_CHUNK) {
        const chunk = valid.slice(i, i + LOOKUP_CHUNK);
        lookups.push(
          db
            .prepare(
              `SELECT entity, id, owner_id, updated_at, server_seq, workout_id, author_id, payload, deleted_at FROM sync_rows WHERE ${chunk
                .map(() => '(entity = ? AND id = ?)')
                .join(' OR ')}`,
            )
            .bind(...chunk.flatMap(({ change }) => [change.entity, change.id])),
        );
      }
      for (const res of await db.batch<Existing>(lookups)) {
        for (const row of res.results) existing.set(`${row.entity}/${row.id}`, row);
      }
    }

    // Decide each change (last write wins by HLC string compare), tracking earlier ones of this batch.
    const state = new Map<string, { updatedAt: string; writeIndex: number }>();
    const pendingSeq: { index: number; writeIndex: number }[] = [];
    const writes: { index: number; change: ValidChange }[] = [];
    for (const { index, change } of valid) {
      const key = `${change.entity}/${change.id}`;
      const base = { entity: change.entity, id: change.id };
      const current = state.get(key);
      const stored = existing.get(key);
      if (!current && stored && !canWrite(user, { ownerId: stored.owner_id })) {
        results[index] = { ...base, status: 'rejected', reason: 'not_owner' };
        continue;
      }
      // Somebody else's row (an assigned program, a coach's comment): the owner only edits their own fields.
      if (
        stored &&
        stored.author_id !== null &&
        stored.author_id !== stored.owner_id &&
        (current || change.updatedAt !== stored.updated_at)
      ) {
        const merged = ownerEdit(change, stored);
        if (merged === null) {
          results[index] = {
            ...base,
            status: 'rejected',
            reason: 'read_only',
            current: rowToChange(stored as unknown as StoredRow),
          };
          continue;
        }
        change.payload = merged;
      }
      const currentStamp = current?.updatedAt ?? stored?.updated_at;
      if (currentStamp !== undefined && change.updatedAt === currentStamp) {
        results[index] = { ...base, status: 'accepted', serverSeq: stored?.server_seq };
        if (current) pendingSeq.push({ index, writeIndex: current.writeIndex });
        continue;
      }
      if (currentStamp !== undefined && change.updatedAt < currentStamp) {
        results[index] = {
          ...base,
          status: 'stale',
          serverSeq: current ? undefined : stored?.server_seq,
        };
        continue;
      }
      state.set(key, { updatedAt: change.updatedAt, writeIndex: writes.length });
      results[index] = { ...base, status: 'accepted' };
      writes.push({ index, change });
    }

    if (writes.length > 0) {
      const n = writes.length;
      const nowIso = new Date(nowMs).toISOString();
      // One atomic batch: reserve n seq numbers, then write the rows with consecutive ones. Atomic so a
      // phone pulling concurrently never sees a higher seq committed before a lower one.
      const statements = [
        db.prepare('UPDATE users SET seq = seq + ? WHERE id = ?').bind(n, user.id),
        ...writes.map(({ change }, k) =>
          db
            .prepare(
              `INSERT INTO sync_rows
                 (entity, id, owner_id, payload, updated_at, device_id, deleted_at, server_seq, workout_id)
               VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, (SELECT seq FROM users WHERE id = ?3) - ?8 + ?9, ?10)
               ON CONFLICT (entity, id) DO UPDATE SET
                 payload = excluded.payload, updated_at = excluded.updated_at,
                 device_id = excluded.device_id, deleted_at = excluded.deleted_at,
                 server_seq = excluded.server_seq,
                 workout_id = COALESCE(excluded.workout_id, sync_rows.workout_id)
               WHERE sync_rows.owner_id = excluded.owner_id AND sync_rows.updated_at < excluded.updated_at
               RETURNING server_seq`,
            )
            .bind(
              change.entity,
              change.id,
              user.id,
              change.payload,
              change.updatedAt,
              deviceId,
              change.deletedAt,
              n,
              k + 1,
              change.workoutId,
            ),
        ),
        // Same batch: flag every workout whose rows changed (the one it was in, and the one it is in).
        ...[...workoutsTouched(writes, existing)].map((workoutId) =>
          markDirtyStatement(db, user.id, workoutId, nowIso),
        ),
      ];
      const batch = await db.batch<{ server_seq: number }>(statements);
      const seqs = writes.map((_, k) => batch[k + 1]?.results[0]?.server_seq);
      writes.forEach(({ index }, k) => {
        const seq = seqs[k];
        const r = results[index];
        if (!r) return;
        if (seq === undefined) {
          // Lost a race against a newer edit committed after our read: it is stale after all.
          r.status = 'stale';
        } else {
          r.serverSeq = seq;
        }
      });
      for (const { index, writeIndex } of pendingSeq) {
        const r = results[index];
        const seq = seqs[writeIndex];
        if (r && seq !== undefined) r.serverSeq = seq;
      }
      await recomputeDirty(db, user.id, DIGEST_RECOMPUTE_BUDGET, nowIso);
    }

    return c.json({
      results: results.map((r) => r as SyncPushResult),
      serverTime: new Date(nowMs).toISOString(),
    } satisfies SyncPushResponse);
  });

  // GET /sync/pull?since=<serverSeq>&limit=<n>
  routes.get('/sync/pull', async (c) => {
    const sinceRaw = c.req.query('since') ?? '0';
    const limitRaw = c.req.query('limit') ?? String(SYNC_PULL_MAX_LIMIT);
    const since = /^\d{1,15}$/.test(sinceRaw) ? Number(sinceRaw) : NaN;
    const limit = /^\d{1,6}$/.test(limitRaw) ? Number(limitRaw) : NaN;
    if (Number.isNaN(since) || Number.isNaN(limit) || limit < 1 || limit > SYNC_PULL_MAX_LIMIT) {
      return fail(400, 'invalid_request');
    }
    const { results } = await c.env.DB.prepare(
      `SELECT ${ROW_COLUMNS} FROM sync_rows
       WHERE owner_id = ? AND server_seq > ? ORDER BY server_seq LIMIT ?`,
    )
      .bind(c.var.user.id, since, limit + 1)
      .all<StoredRow>();
    const hasMore = results.length > limit;
    const changes = results.slice(0, limit).map(rowToChange);
    return c.json({
      changes,
      nextSince: changes.length > 0 ? changes[changes.length - 1]!.serverSeq : since,
      hasMore,
      serverTime: new Date(clock()).toISOString(),
    } satisfies SyncPullResponse);
  });

  registerBootstrapRoutes(routes, deps);

  return routes;
}

/** Ids of the workouts whose digest must be recomputed after these writes. */
function workoutsTouched(
  writes: { change: ValidChange }[],
  existing: Map<string, Existing>,
): Set<string> {
  const ids = new Set<string>();
  for (const { change } of writes) {
    if (change.workoutId !== null) ids.add(change.workoutId);
    const stored = existing.get(`${change.entity}/${change.id}`)?.workout_id;
    if (stored) ids.add(stored);
  }
  return ids;
}
