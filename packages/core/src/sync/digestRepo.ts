import type { ID, Repositories, WorkoutDigest } from '../contracts';

/**
 * Local store of the digests of the workouts that are only in the account (Workout.onlyInAccount).
 * The contract's `Repositories` has no place for it (to propose to the orchestrator): both
 * implementations attach it as `digests` and services find it with `digestsOf`.
 */
export interface DigestRepo {
  all(): Promise<Map<ID, WorkoutDigest>>;
  get(workoutId: ID): Promise<WorkoutDigest | null>;
  put(digest: WorkoutDigest): Promise<void>;
  remove(workoutId: ID): Promise<void>;
  clear(): Promise<void>;
}

export type RepositoriesWithDigests = Repositories & { digests: DigestRepo };

/** The digest store of these repositories, when they have one. */
export const digestsOf = (repos: Repositories): DigestRepo | undefined =>
  (repos as Partial<RepositoriesWithDigests>).digests;
