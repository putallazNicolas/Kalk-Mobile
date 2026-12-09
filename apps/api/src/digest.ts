import { WORKOUT_DIGEST_VERSION, type WorkoutDigest } from '@gym/core';

/** A stored row as the digest function sees it: entity, id and the parsed payload. */
export interface DigestSourceRow {
  entity: string;
  id: string;
  payload: Record<string, unknown>;
}

/**
 * PLACEHOLDER with the signature of `digestFromSyncRows` from @gym/core (written on
 * `feat/workout-digest`): the live rows of one workout (its "workout" row, exercises, groups, sets,
 * set accessories) plus the "exercise" rows they reference -> its WorkoutDigest, or null when the
 * workout row is missing. When that lands, delete the body and re-export:
 *   export { digestFromSyncRows } from '@gym/core';
 * It deliberately holds no stats logic: it only fills the identifying fields and counts rows.
 */
export function digestFromSyncRows(rows: DigestSourceRow[]): WorkoutDigest | null {
  const workout = rows.find((r) => r.entity === 'workout');
  if (!workout) return null;
  const p = workout.payload;
  const sets = rows.filter((r) => r.entity === 'workoutSet').length;
  return {
    version: WORKOUT_DIGEST_VERSION,
    workoutId: workout.id,
    kind: p.kind === 'routine' ? 'routine' : 'free',
    name: typeof p.name === 'string' ? p.name : '',
    startedAt: typeof p.startedAt === 'string' ? p.startedAt : '',
    ...(typeof p.finishedAt === 'string' ? { finishedAt: p.finishedAt } : {}),
    durationSeconds: 0,
    completedSets: 0,
    totalSets: sets,
    volumeKg: 0,
    timedSecondsTotal: 0,
    exerciseCount: 0,
    accessoriesTracked: false,
    exercises: [],
  };
}
