import { NotFoundError, type WorkoutCommentRepo } from '../contracts';
import type { SqliteContext } from './context';
import { inTransaction } from './driver';
import { WORKOUT_COMMENTS, fromRow, selectAll, selectById, upsertRow } from './tables';

export function createCommentRepo({ db, now }: SqliteContext): WorkoutCommentRepo {
  return {
    async listByWorkout(workoutId) {
      return selectAll(
        db,
        WORKOUT_COMMENTS,
        '"workoutId" = ? AND "deletedAt" IS NULL',
        [workoutId],
        '"createdAt", rowid',
      );
    },

    async upsertFromSync(comment) {
      // What the server wrote must not echo back: the outbox triggers are off meanwhile.
      await inTransaction(db, async () => {
        await db.run(`UPDATE sync_flags SET "value" = 1 WHERE "key" = 'applying'`);
        try {
          await upsertRow(db, WORKOUT_COMMENTS, comment, ['id']);
        } finally {
          await db.run(`UPDATE sync_flags SET "value" = 0 WHERE "key" = 'applying'`);
        }
      });
    },

    async markRead(id) {
      const found = await selectById(db, WORKOUT_COMMENTS, id);
      if (!found) throw new NotFoundError('WorkoutComment', id);
      if (found.readAt !== undefined) return found;
      // Only `readAt` is written (the outbox triggers pick it up); `updatedAt` stays the coach's.
      await db.run('UPDATE workout_comments SET "readAt" = ? WHERE "id" = ?', [now(), id]);
      const row = await db.first('SELECT * FROM workout_comments WHERE "id" = ?', [id]);
      return fromRow(WORKOUT_COMMENTS, row ?? {});
    },
  };
}
