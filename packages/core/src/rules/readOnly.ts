import { ReadOnlyByCoachError, type Exercise, type ID } from '../contracts';

/**
 * V3 (docs/V3-PLAN.md §11): a row whose `authorId` is set and is not its owner was written by a
 * coach. Undefined `authorId` means the owner (every row before V3). When the server "releases" a
 * program (§6) it rewrites `authorId` to the student and the row is unlocked, with no local state.
 */
export const isWrittenByCoach = (row: { ownerId: ID; authorId?: ID }): boolean =>
  row.authorId !== undefined && row.authorId !== row.ownerId;

/** Throws ReadOnlyByCoachError for a routine written by a coach; returns it otherwise. */
export function assertRoutineWritable<T extends { id: ID; ownerId: ID; authorId?: ID }>(
  routine: T,
): T {
  if (isWrittenByCoach(routine)) throw new ReadOnlyByCoachError('routine', routine.id);
  return routine;
}

/** Throws ReadOnlyByCoachError for an exercise written by a coach; returns it otherwise. */
export function assertExerciseWritable<T extends { id: ID; ownerId: ID; authorId?: ID }>(
  exercise: T,
): T {
  if (isWrittenByCoach(exercise)) throw new ReadOnlyByCoachError('exercise', exercise.id);
  return exercise;
}

/** The derived `readOnly` flag of a read shape: present (true) only when locked. */
export function withReadOnly<T extends { ownerId: ID; authorId?: ID }>(
  row: T,
): T & { readOnly?: boolean } {
  return isWrittenByCoach(row) ? { ...row, readOnly: true } : row;
}

export const exerciseWithReadOnly = (e: Exercise): Exercise => withReadOnly(e);
