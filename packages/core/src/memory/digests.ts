import type { DigestRepo } from '../sync/digestRepo';
import type { MemoryContext } from './state';

export function createDigestRepo({ state }: MemoryContext): DigestRepo {
  return {
    async all() {
      return new Map(
        [...state.digests].map(([id, digest]) => [id, structuredClone(digest)] as const),
      );
    },
    async get(workoutId) {
      const found = state.digests.get(workoutId);
      return found ? structuredClone(found) : null;
    },
    async put(digest) {
      state.digests.set(digest.workoutId, structuredClone(digest));
    },
    async remove(workoutId) {
      state.digests.delete(workoutId);
    },
    async clear() {
      state.digests.clear();
    },
  };
}
