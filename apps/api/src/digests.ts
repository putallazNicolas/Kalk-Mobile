import type { WorkoutDigest } from '@gym/core';
import { digestFromSyncRows, type DigestSyncRow } from './digest';

/**
 * Digests recomputed per request (push, and each bootstrap page), oldest dirty first. Cloudflare's
 * free plan gives 10 ms of CPU per request: lower this, or move to the paid plan, if it does not fit.
 */
export const DIGEST_RECOMPUTE_BUDGET = 25;
/** Bound parameters per statement: D1 allows 100. */
const IN_CHUNK = 90;

/**
 * Statement that flags a workout's digest as stale (creates its row if needed). `dirty_seq` is the
 * user's seq when the digest FIRST became stale (kept while it stays stale): a bootstrap snapshot
 * taken at `since` must wait for digests stale since before `since`, never for later changes.
 * Run it after the batch statement that reserves the push's seq numbers.
 */
export function markDirtyStatement(
  db: D1Database,
  ownerId: string,
  workoutId: string,
  nowIso: string,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO workout_digests (owner_id, workout_id, payload, dirty, updated_at, dirty_seq)
       VALUES (?1, ?2, NULL, 1, ?3, (SELECT seq FROM users WHERE id = ?1))
       ON CONFLICT (owner_id, workout_id) DO UPDATE SET
         dirty_seq = CASE WHEN dirty = 1 THEN MIN(dirty_seq, excluded.dirty_seq) ELSE excluded.dirty_seq END,
         dirty = 1, updated_at = ?3`,
    )
    .bind(ownerId, workoutId, nowIso);
}

interface RawRow {
  entity: string;
  id: string;
  workout_id: string | null;
  payload: string;
}

interface DirtyRef {
  workout_id: string;
  updated_at: string;
}

type PlannedDays = Map<
  string,
  { exercises: { id: string; plannedSets: { weightKg?: number }[] }[] }
>;

/** The planned exercises (with their planned weights) of the days the dirty workouts were done on. */
async function plannedDaysOf(
  db: D1Database,
  ownerId: string,
  byWorkout: Map<string, DigestSyncRow[]>,
): Promise<PlannedDays> {
  const dayIds = new Set<string>();
  for (const rows of byWorkout.values()) {
    const dayId = rows.find((r) => r.entity === 'workout')?.payload?.dayId;
    if (typeof dayId === 'string') dayIds.add(dayId);
  }
  const days: PlannedDays = new Map();
  const wanted = [...dayIds];
  const lookups = [];
  for (let i = 0; i < wanted.length; i += IN_CHUNK) {
    const chunk = wanted.slice(i, i + IN_CHUNK);
    lookups.push(
      db
        .prepare(
          `SELECT payload FROM sync_rows
           WHERE owner_id = ? AND entity = 'plannedExercise' AND deleted_at IS NULL
             AND json_extract(payload, '$.dayId') IN (${chunk.map(() => '?').join(',')})`,
        )
        .bind(ownerId, ...chunk),
    );
  }
  if (lookups.length === 0) return days;
  for (const res of await db.batch<{ payload: string }>(lookups)) {
    for (const r of res.results) {
      const p = JSON.parse(r.payload) as {
        id: string;
        dayId: string;
        plannedSets?: { weightKg?: number }[];
      };
      const day = days.get(p.dayId) ?? { exercises: [] };
      day.exercises.push({ id: p.id, plannedSets: p.plannedSets ?? [] });
      days.set(p.dayId, day);
    }
  }
  return days;
}

function plannedDayOption(days: PlannedDays, own: DigestSyncRow[]) {
  const dayId = own.find((r) => r.entity === 'workout')?.payload?.dayId;
  const day = typeof dayId === 'string' ? days.get(dayId) : undefined;
  return day ? { plannedDay: day } : {};
}

/**
 * Recomputes up to `budget` dirty digests of one user, oldest first. Without `scope`: any dirty
 * digest of the user (push). With `scope`: only those among `scope.ids` that went stale at or before
 * `scope.since` (bootstrap); `remaining` says how many of those are still dirty afterwards.
 * Reads are batched (D1 queries count toward a Worker's per-request limit).
 */
export async function recomputeDirty(
  db: D1Database,
  ownerId: string,
  budget: number,
  nowIso: string,
  scope?: { ids: string[]; since: number },
): Promise<{ remaining: number }> {
  let pending: DirtyRef[];
  if (scope) {
    const lookups = [];
    for (let i = 0; i < scope.ids.length; i += IN_CHUNK) {
      const chunk = scope.ids.slice(i, i + IN_CHUNK);
      lookups.push(
        db
          .prepare(
            `SELECT workout_id, updated_at FROM workout_digests
             WHERE owner_id = ? AND dirty = 1 AND dirty_seq <= ?
               AND workout_id IN (${chunk.map(() => '?').join(',')})`,
          )
          .bind(ownerId, scope.since, ...chunk),
      );
    }
    const found = lookups.length > 0 ? await db.batch<DirtyRef>(lookups) : [];
    pending = found
      .flatMap((r) => r.results)
      .sort((a, b) =>
        a.updated_at === b.updated_at
          ? a.workout_id < b.workout_id
            ? -1
            : 1
          : a.updated_at < b.updated_at
            ? -1
            : 1,
      );
  } else {
    const { results } = await db
      .prepare(
        `SELECT workout_id, updated_at FROM workout_digests WHERE owner_id = ? AND dirty = 1
         ORDER BY updated_at, workout_id LIMIT ?`,
      )
      .bind(ownerId, budget)
      .all<DirtyRef>();
    pending = results;
  }
  const dirty = pending.slice(0, budget);
  const remaining = scope ? pending.length - dirty.length : 0;
  if (dirty.length === 0) return { remaining };
  const ids = dirty.map((d) => d.workout_id);

  const { results: rows } = await db
    .prepare(
      `SELECT entity, id, workout_id, payload FROM sync_rows
       WHERE owner_id = ? AND deleted_at IS NULL AND workout_id IN (${ids.map(() => '?').join(',')})`,
    )
    .bind(ownerId, ...ids)
    .all<RawRow>();
  const byWorkout = new Map<string, DigestSyncRow[]>();
  const exerciseIds = new Set<string>();
  for (const r of rows) {
    if (r.workout_id === null) continue;
    const payload = JSON.parse(r.payload) as Record<string, unknown>;
    const list = byWorkout.get(r.workout_id) ?? [];
    list.push({ entity: r.entity, payload });
    byWorkout.set(r.workout_id, list);
    if (r.entity === 'workoutExercise' && typeof payload.exerciseId === 'string') {
      exerciseIds.add(payload.exerciseId);
    }
  }

  // The exercise rows the workout rows point to (names, tracking types).
  const exercises = new Map<string, DigestSyncRow & { id: string }>();
  const lookups = [];
  const wanted = [...exerciseIds];
  for (let i = 0; i < wanted.length; i += IN_CHUNK) {
    const chunk = wanted.slice(i, i + IN_CHUNK);
    lookups.push(
      db
        .prepare(
          `SELECT entity, id, workout_id, payload FROM sync_rows
           WHERE owner_id = ? AND entity = 'exercise' AND deleted_at IS NULL
             AND id IN (${chunk.map(() => '?').join(',')})`,
        )
        .bind(ownerId, ...chunk),
    );
  }
  if (lookups.length > 0) {
    for (const res of await db.batch<RawRow>(lookups)) {
      for (const r of res.results) {
        exercises.set(r.id, {
          id: r.id,
          entity: r.entity,
          payload: JSON.parse(r.payload) as Record<string, unknown>,
        });
      }
    }
  }

  const plannedDays = await plannedDaysOf(db, ownerId, byWorkout);

  const writes: D1PreparedStatement[] = [];
  // Guarded by the `updated_at` seen above: a push that re-flagged the workout meanwhile keeps it dirty.
  for (const { workout_id: workoutId, updated_at: seen } of dirty) {
    const own = byWorkout.get(workoutId) ?? [];
    const referenced = own.flatMap((r) => {
      const exerciseId = r.entity === 'workoutExercise' ? r.payload?.exerciseId : undefined;
      const ex = typeof exerciseId === 'string' ? exercises.get(exerciseId) : undefined;
      return ex ? [ex] : [];
    });
    const unique = [...new Map(referenced.map((e) => [e.id, e])).values()];
    // A digest that throws must not wedge anything: it is stored clean with no payload, and the
    // bootstrap then sends that workout complete.
    let digest: WorkoutDigest | null | 'failed';
    try {
      digest = digestFromSyncRows(
        [...own, ...unique.map(({ entity, payload }) => ({ entity, payload }))],
        { now: nowIso, ...plannedDayOption(plannedDays, own) },
      );
    } catch (error) {
      console.error(
        `digest failed for workout ${workoutId}`,
        error instanceof Error ? error.message : 'unknown',
      );
      digest = 'failed';
    }
    writes.push(
      digest === null
        ? db
            .prepare(
              'DELETE FROM workout_digests WHERE owner_id = ? AND workout_id = ? AND updated_at = ?',
            )
            .bind(ownerId, workoutId, seen)
        : db
            .prepare(
              `UPDATE workout_digests SET payload = ?, dirty = 0, updated_at = ?
               WHERE owner_id = ? AND workout_id = ? AND updated_at = ?`,
            )
            .bind(
              digest === 'failed' ? null : JSON.stringify(digest),
              nowIso,
              ownerId,
              workoutId,
              seen,
            ),
    );
  }
  await db.batch(writes);
  return { remaining };
}
