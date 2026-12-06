import {
  HLC_MAX_DRIFT_MS,
  SYNC_ENTITIES,
  SYNC_PULL_MAX_LIMIT,
  SYNC_PUSH_MAX_CHANGES,
  type ApiErrorCode,
  type SyncEntity,
  type SyncPullResponse,
  type SyncPulledChange,
  type SyncPushResponse,
  type SyncPushResult,
} from '@gym/core';
import { Hono } from 'hono';
import { requireAuth, type AppEnv, type AuthedUser, type Deps } from './auth';

const ENTITIES: ReadonlySet<string> = new Set(SYNC_ENTITIES);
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
  return { entity: c.entity as SyncEntity, id: c.id, updatedAt, deletedAt, payload };
}

interface Existing {
  entity: string;
  id: string;
  owner_id: string;
  updated_at: string;
  server_seq: number;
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
              `SELECT entity, id, owner_id, updated_at, server_seq FROM sync_rows WHERE ${chunk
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
      // One atomic batch: reserve n seq numbers, then write the rows with consecutive ones. Atomic so a
      // phone pulling concurrently never sees a higher seq committed before a lower one.
      const statements = [
        db.prepare('UPDATE users SET seq = seq + ? WHERE id = ?').bind(n, user.id),
        ...writes.map(({ change }, k) =>
          db
            .prepare(
              `INSERT INTO sync_rows
                 (entity, id, owner_id, payload, updated_at, device_id, deleted_at, server_seq)
               VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, (SELECT seq FROM users WHERE id = ?3) - ?8 + ?9)
               ON CONFLICT (entity, id) DO UPDATE SET
                 payload = excluded.payload, updated_at = excluded.updated_at,
                 device_id = excluded.device_id, deleted_at = excluded.deleted_at,
                 server_seq = excluded.server_seq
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
            ),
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
      `SELECT entity, id, payload, updated_at, deleted_at, server_seq FROM sync_rows
       WHERE owner_id = ? AND server_seq > ? ORDER BY server_seq LIMIT ?`,
    )
      .bind(c.var.user.id, since, limit + 1)
      .all<{
        entity: SyncEntity;
        id: string;
        payload: string | null;
        updated_at: string;
        deleted_at: string | null;
        server_seq: number;
      }>();
    const hasMore = results.length > limit;
    const changes: SyncPulledChange[] = results.slice(0, limit).map((r) => ({
      entity: r.entity,
      id: r.id,
      updatedAt: r.updated_at,
      deletedAt: r.deleted_at,
      payload: r.payload === null ? null : (JSON.parse(r.payload) as Record<string, unknown>),
      serverSeq: r.server_seq,
    }));
    return c.json({
      changes,
      nextSince: changes.length > 0 ? changes[changes.length - 1]!.serverSeq : since,
      hasMore,
      serverTime: new Date(clock()).toISOString(),
    } satisfies SyncPullResponse);
  });

  return routes;
}
