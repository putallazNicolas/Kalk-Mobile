import { NotFoundError, type WorkoutCommentRepo } from '../contracts';
import type { MemoryContext } from './state';

export function createCommentRepo({ state, now }: MemoryContext): WorkoutCommentRepo {
  return {
    async listByWorkout(workoutId) {
      return [...state.workoutComments.values()]
        .filter((c) => c.workoutId === workoutId && c.deletedAt === undefined)
        .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0))
        .map((c) => ({ ...c }));
    },

    async upsertFromSync(comment) {
      state.workoutComments.set(comment.id, { ...comment });
    },

    async markRead(id) {
      const found = state.workoutComments.get(id);
      if (!found) throw new NotFoundError('WorkoutComment', id);
      if (found.readAt === undefined) found.readAt = now();
      return { ...found };
    },
  };
}
