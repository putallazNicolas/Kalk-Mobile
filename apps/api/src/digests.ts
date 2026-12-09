import type { WorkoutDigest } from '@gym/core';
import { digestFromSyncRows, type DigestSourceRow } from './digest';

/**
 * Digests recomputed per request (push, and each bootstrap page), oldest dirty first. Cloudflare's
 * free plan gives 10 ms of CPU per request: lower this, or move to the paid plan, if it does not fit.
 */
export const DIGEST_RECOMPUTE_BUDGET = 25;
/** Bound parameters per statement: D1 allows 100. */
const IN_CHUNK = 90;

/** Statement that flags a workout's digest as stale (creates its row if needed). */
export function markDirtyStatement(
  db: D1Database,
  ownerId: string,
  workoutId: string,
  nowIso: string,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO workout_digests (owner_id, workout_id, payload, dirty, updated_at)
       VALUES (?1, ?2, NULL, 1, ?3)
       ON CONFLICT (owner_id, workout_id) DO UPDATE SET dirty = 1, updated_at = ?3`,
    )
    .bind(ownerId, workoutId, nowIso);
}

export async function countDirty(db: D1Database, ownerId: string): Promise<number> {
  const row = await db
    .prepare('SELECT COUNT(*) AS n FROM workout_digests WHERE owner_id = ? AND dirty = 1')
    .bind(ownerId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

interface RawRow {
  entity: string;
  id: string;
  workout_id: string | null;
  payload: string;
}

/**
 * Recomputes up to `budget` dirty digests of one user, oldest first. A digest whose workout is gone
 * or deleted is removed. Three reads and one write batch, whatever the budget (D1 queries count
 * toward a Worker's per-request limit).
 */
export async function recomputeDirty(
  db: D1Database,
  ownerId: string,
  budget: number,
  nowIso: string,
): Promise<void> {
  const { results: dirty } = await db
    .prepare(
      `SELECT workout_id, updated_at FROM workout_digests WHERE owner_id = ? AND dirty = 1
       ORDER BY updated_at, workout_id LIMIT ?`,
    )
    .bind(ownerId, budget)
    .all<{ workout_id: string; updated_at: string }>();
  if (dirty.length === 0) return;
  const ids = dirty.map((d) => d.workout_id);

  const { results: rows } = await db
    .prepare(
      `SELECT entity, id, workout_id, payload FROM sync_rows
       WHERE owner_id = ? AND deleted_at IS NULL AND workout_id IN (${ids.map(() => '?').join(',')})`,
    )
    .bind(ownerId, ...ids)
    .all<RawRow>();
  const byWorkout = new Map<string, DigestSourceRow[]>();
  const exerciseIds = new Set<string>();
  for (const r of rows) {
    if (r.workout_id === null) continue;
    const payload = JSON.parse(r.payload) as Record<string, unknown>;
    const list = byWorkout.get(r.workout_id) ?? [];
    list.push({ entity: r.entity, id: r.id, payload });
    byWorkout.set(r.workout_id, list);
    if (r.entity === 'workoutExercise' && typeof payload.exerciseId === 'string') {
      exerciseIds.add(payload.exerciseId);
    }
  }

  // The exercise rows the workout rows point to (names, tracking types).
  const exercises = new Map<string, DigestSourceRow>();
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
          entity: r.entity,
          id: r.id,
          payload: JSON.parse(r.payload) as Record<string, unknown>,
        });
      }
    }
  }

  const writes: D1PreparedStatement[] = [];
  // Guarded by the `updated_at` seen above: a push that re-flagged the workout meanwhile keeps it dirty.
  for (const { workout_id: workoutId, updated_at: seen } of dirty) {
    const own = byWorkout.get(workoutId) ?? [];
    const referenced = own.flatMap((r) => {
      const exerciseId = r.entity === 'workoutExercise' ? r.payload.exerciseId : undefined;
      const ex = typeof exerciseId === 'string' ? exercises.get(exerciseId) : undefined;
      return ex ? [ex] : [];
    });
    const unique = [...new Map(referenced.map((e) => [e.id, e])).values()];
    const digest: WorkoutDigest | null = digestFromSyncRows([...own, ...unique]);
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
            .bind(JSON.stringify(digest), nowIso, ownerId, workoutId, seen),
    );
  }
  await db.batch(writes);
}
