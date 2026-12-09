import type { WorkoutDigest } from '../contracts';
import type { DigestRepo } from '../sync/digestRepo';
import type { SqliteContext } from './context';

export function createDigestRepo({ db }: SqliteContext): DigestRepo {
  return {
    async all() {
      const rows = await db.all<{ workoutId: string; digest: string }>(
        'SELECT "workoutId", "digest" FROM workout_digests',
      );
      return new Map(rows.map((r) => [r.workoutId, JSON.parse(r.digest) as WorkoutDigest]));
    },
    async get(workoutId) {
      const row = await db.first<{ digest: string }>(
        'SELECT "digest" FROM workout_digests WHERE "workoutId" = ?',
        [workoutId],
      );
      return row ? (JSON.parse(row.digest) as WorkoutDigest) : null;
    },
    async put(digest) {
      await db.run(
        `INSERT INTO workout_digests ("workoutId", "digest") VALUES (?, ?)
         ON CONFLICT("workoutId") DO UPDATE SET "digest" = excluded."digest"`,
        [digest.workoutId, JSON.stringify(digest)],
      );
    },
    async remove(workoutId) {
      await db.run('DELETE FROM workout_digests WHERE "workoutId" = ?', [workoutId]);
    },
    async clear() {
      await db.run('DELETE FROM workout_digests');
    },
  };
}
