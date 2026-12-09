import {
  BOOTSTRAP_FULL_WORKOUTS,
  SYNC_PULL_MAX_LIMIT,
  WORKOUT_SCOPED_ENTITIES,
  type SyncBootstrapResponse,
  type SyncWorkoutResponse,
  type WorkoutDigest,
} from '@gym/core';
import type { Hono } from 'hono';
import { requireAuth, type AppEnv, type Deps } from './auth';
import { DIGEST_RECOMPUTE_BUDGET, recomputeDirty } from './digests';
import { ROW_COLUMNS, rowToChange, type StoredRow } from './rows';

const ID_RE = /^[A-Za-z0-9_.:-]{1,200}$/;
/** Unfinished workouts that also travel complete (normally 0 or 1; the cap bounds the cursor). */
const MAX_UNFINISHED_FULL = 20;
const IN_CHUNK = 90;
/** Entities that are history: the workout itself and everything that hangs from it. */
const HISTORY_ENTITIES: readonly string[] = ['workout', ...WORKOUT_SCOPED_ENTITIES];

/**
 * Opaque pagination cursor (base64url JSON). Fixed on the first page so every page sees the same
 * world: `since` is users.seq then, `full` the workouts that go complete, `after` the last
 * server_seq sent. Order is by server_seq, which is unique per user, so pages have no gaps or repeats.
 */
interface Cursor {
  v: 1;
  since: number;
  after: number;
  full: string[];
}

export function encodeCursor(cursor: Cursor): string {
  return btoa(JSON.stringify(cursor)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeCursor(raw: string): Cursor | null {
  try {
    const parsed: unknown = JSON.parse(atob(raw.replace(/-/g, '+').replace(/_/g, '/')));
    if (typeof parsed !== 'object' || parsed === null) return null;
    const c = parsed as Record<string, unknown>;
    if (
      c.v !== 1 ||
      !Number.isSafeInteger(c.since) ||
      !Number.isSafeInteger(c.after) ||
      (c.since as number) < 0 ||
      (c.after as number) < 0 ||
      !Array.isArray(c.full) ||
      c.full.length > BOOTSTRAP_FULL_WORKOUTS + MAX_UNFINISHED_FULL ||
      !c.full.every((id) => typeof id === 'string' && ID_RE.test(id))
    ) {
      return null;
    }
    return { v: 1, since: c.since as number, after: c.after as number, full: c.full as string[] };
  } catch {
    return null;
  }
}

function badRequest() {
  return Response.json({ error: 'invalid_request' }, { status: 400 });
}

export function registerBootstrapRoutes(routes: Hono<AppEnv>, deps: Deps): void {
  const clock = () => (deps.now ?? Date.now)();
  const auth = requireAuth(deps);

  // GET /sync/bootstrap?cursor=<opaque>&limit=<n>
  routes.get('/sync/bootstrap', auth, async (c) => {
    const limitRaw = c.req.query('limit') ?? String(SYNC_PULL_MAX_LIMIT);
    const limit = /^\d{1,6}$/.test(limitRaw) ? Number(limitRaw) : NaN;
    if (Number.isNaN(limit) || limit < 1 || limit > SYNC_PULL_MAX_LIMIT) return badRequest();
    const cursorRaw = c.req.query('cursor');
    const db = c.env.DB;
    const ownerId = c.var.user.id;
    const nowMs = clock();
    const nowIso = new Date(nowMs).toISOString();

    let cursor: Cursor;
    if (cursorRaw === undefined || cursorRaw === '') {
      const seq = await db
        .prepare('SELECT seq FROM users WHERE id = ?')
        .bind(ownerId)
        .first<{ seq: number }>();
      const since = seq?.seq ?? 0;
      const pick = (extra: string, max: number) =>
        db
          .prepare(
            `SELECT id FROM sync_rows
             WHERE owner_id = ?1 AND entity = 'workout' AND deleted_at IS NULL AND server_seq <= ?2 ${extra}
             ORDER BY json_extract(payload, '$.startedAt') DESC, id DESC LIMIT ${max}`,
          )
          .bind(ownerId, since);
      const [newest, unfinished] = await db.batch<{ id: string }>([
        pick('', BOOTSTRAP_FULL_WORKOUTS),
        pick("AND json_extract(payload, '$.finishedAt') IS NULL", MAX_UNFINISHED_FULL),
      ]);
      const full = [
        ...new Set([...(newest?.results ?? []), ...(unfinished?.results ?? [])].map((r) => r.id)),
      ];
      cursor = { v: 1, since, after: 0, full };
    } else {
      const decoded = decodeCursor(cursorRaw);
      if (!decoded) return badRequest();
      cursor = decoded;
    }

    const serverTime = nowIso;
    const empty = (hasMore: boolean, next?: Cursor, total = 0): SyncBootstrapResponse => ({
      changes: [],
      digests: [],
      ...(next ? { cursor: encodeCursor(next) } : {}),
      hasMore,
      since: cursor.since,
      totalWorkouts: total,
      serverTime,
    });

    // Rows of this page, by entity (never by workout_id): every not-history row, every "workout"
    // row, and the rows of the workouts that go complete. A history row with no workout_id never
    // matches, so it can never leave as not-history.
    const fullClause =
      cursor.full.length > 0 ? `OR workout_id IN (${cursor.full.map(() => '?').join(',')})` : '';
    const [rowsRes, totalRes] = await db.batch<StoredRow & { n?: number }>([
      db
        .prepare(
          `SELECT ${ROW_COLUMNS} FROM sync_rows
           WHERE owner_id = ? AND deleted_at IS NULL AND server_seq <= ? AND server_seq > ?
             AND (entity NOT IN (${HISTORY_ENTITIES.map(() => '?').join(',')})
                  OR entity = 'workout' ${fullClause})
           ORDER BY server_seq LIMIT ?`,
        )
        .bind(ownerId, cursor.since, cursor.after, ...HISTORY_ENTITIES, ...cursor.full, limit + 1),
      totalStatement(db, ownerId, cursor.since),
    ]);
    const rows = rowsRes?.results ?? [];
    const total = (totalRes?.results[0] as { n?: number } | undefined)?.n ?? 0;
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    const nextCursor = hasMore && last ? { ...cursor, after: last.server_seq } : undefined;

    // Digests of this page's older workouts must be current before they are served, but only the
    // ones that went stale before `since`: later changes reach the phone through the incremental
    // pull, so a nonstop pusher cannot starve the bootstrap. If the budget did not finish them,
    // answer an empty page with the same cursor: the phone asks again and each call progresses.
    const fullSet = new Set(cursor.full);
    const older = page.filter((r) => r.entity === 'workout' && !fullSet.has(r.id)).map((r) => r.id);
    if (older.length > 0) {
      const { remaining } = await recomputeDirty(db, ownerId, DIGEST_RECOMPUTE_BUDGET, nowIso, {
        ids: older,
        since: cursor.since,
      });
      if (remaining > 0) return c.json(empty(true, cursor, total));
    }

    const digests: WorkoutDigest[] = [];
    const changes = page.map(rowToChange);
    if (older.length > 0) {
      const lookups = [];
      for (let i = 0; i < older.length; i += IN_CHUNK) {
        const chunk = older.slice(i, i + IN_CHUNK);
        lookups.push(
          db
            .prepare(
              `SELECT workout_id, payload FROM workout_digests
               WHERE owner_id = ? AND payload IS NOT NULL
                 AND workout_id IN (${chunk.map(() => '?').join(',')})`,
            )
            .bind(ownerId, ...chunk),
        );
      }
      const byId = new Map<string, WorkoutDigest>();
      for (const res of await db.batch<{ workout_id: string; payload: string }>(lookups)) {
        for (const r of res.results) byId.set(r.workout_id, JSON.parse(r.payload) as WorkoutDigest);
      }
      const unusable: string[] = [];
      for (const id of older) {
        const d = byId.get(id);
        if (d) digests.push(d);
        else unusable.push(id);
      }
      // A workout with no usable digest (its computation failed) travels complete, as if in `full`.
      // Its other rows are not in the stream (not in `full`), so they cannot repeat on another page.
      if (unusable.length > 0) {
        const children = [];
        for (let i = 0; i < unusable.length; i += IN_CHUNK) {
          const chunk = unusable.slice(i, i + IN_CHUNK);
          children.push(
            db
              .prepare(
                `SELECT ${ROW_COLUMNS} FROM sync_rows
                 WHERE owner_id = ? AND deleted_at IS NULL AND server_seq <= ? AND entity <> 'workout'
                   AND workout_id IN (${chunk.map(() => '?').join(',')})`,
              )
              .bind(ownerId, cursor.since, ...chunk),
          );
        }
        for (const res of await db.batch<StoredRow>(children)) {
          changes.push(...res.results.map(rowToChange));
        }
        changes.sort((a, b) => a.serverSeq - b.serverSeq);
      }
    }

    const body: SyncBootstrapResponse = {
      changes,
      digests,
      ...(nextCursor ? { cursor: encodeCursor(nextCursor) } : {}),
      hasMore,
      since: cursor.since,
      totalWorkouts: total,
      serverTime,
    };
    return c.json(body);
  });

  // GET /sync/workouts/<id>: one workout complete (to download an old one).
  routes.get('/sync/workouts/:id', auth, async (c) => {
    const id = c.req.param('id');
    const notFound = () => c.json({ error: 'not_found' }, 404);
    if (!ID_RE.test(id)) return notFound();
    const { results } = await c.env.DB.prepare(
      `SELECT ${ROW_COLUMNS} FROM sync_rows
       WHERE owner_id = ? AND workout_id = ? AND deleted_at IS NULL ORDER BY server_seq`,
    )
      .bind(c.var.user.id, id)
      .all<StoredRow>();
    if (!results.some((r) => r.entity === 'workout' && r.id === id)) return notFound();
    return c.json({
      changes: results.map(rowToChange),
      serverTime: new Date(clock()).toISOString(),
    } satisfies SyncWorkoutResponse);
  });
}

function totalStatement(db: D1Database, ownerId: string, since: number): D1PreparedStatement {
  return db
    .prepare(
      `SELECT COUNT(*) AS n FROM sync_rows
       WHERE owner_id = ? AND entity = 'workout' AND deleted_at IS NULL AND server_seq <= ?`,
    )
    .bind(ownerId, since);
}
