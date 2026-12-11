import type { CoachFailure, WorkoutComment } from '@gym/core';
import { useCallback, useState } from 'react';

import { useCoach } from './CoachProvider';

/** The cache key of a student's workout detail (the coach workout screen loads it with it): writes drop it so the next load is current. */
export const coachWorkoutKey = (studentId: string, workoutId: string) =>
  `workout:${studentId}:${workoutId}`;

export interface WorkoutComments {
  /** The coach's own comments on this workout, oldest first. */
  comments: WorkoutComment[];
  send: (text: string) => Promise<CoachFailure | null>;
  edit: (commentId: string, text: string) => Promise<CoachFailure | null>;
  remove: (commentId: string) => Promise<CoachFailure | null>;
}

/**
 * The coach's comments on one workout of a student, with the writes through the coach client:
 * `initial` is what the workout detail answered (`CoachWorkoutDetailResponse.comments`). Each write
 * resolves to null or why it failed (nothing changes then) and drops the cached detail.
 *
 *     const c = useWorkoutComments(studentId, workoutId, detail.comments);
 *     <CommentComposer onSend={c.send} />
 */
export function useWorkoutComments(
  studentId: string,
  workoutId: string,
  initial: readonly WorkoutComment[],
): WorkoutComments {
  const { client, cache } = useCoach();
  const [held, setHeld] = useState<{ from: readonly WorkoutComment[]; list: WorkoutComment[] }>(
    () => ({ from: initial, list: [...initial] }),
  );
  // A fresh answer of the detail replaces what the screen holds.
  if (held.from !== initial) setHeld({ from: initial, list: [...initial] });
  const comments = held.list;
  const setComments = useCallback(
    (update: (list: WorkoutComment[]) => WorkoutComment[]) =>
      setHeld((h) => ({ ...h, list: update(h.list) })),
    [],
  );

  const done = useCallback(
    () => cache.invalidate(coachWorkoutKey(studentId, workoutId)),
    [cache, studentId, workoutId],
  );

  const send = useCallback(
    async (text: string) => {
      const res = await client.createComment(workoutId, text);
      if (!res.ok) return res.reason;
      setComments((list) => [...list, res.value.comment]);
      done();
      return null;
    },
    [client, workoutId, done, setComments],
  );
  const edit = useCallback(
    async (commentId: string, text: string) => {
      const res = await client.editComment(commentId, text);
      if (!res.ok) return res.reason;
      setComments((list) => list.map((c) => (c.id === commentId ? res.value.comment : c)));
      done();
      return null;
    },
    [client, done, setComments],
  );
  const remove = useCallback(
    async (commentId: string) => {
      const res = await client.deleteComment(commentId);
      if (!res.ok) return res.reason;
      setComments((list) => list.filter((c) => c.id !== commentId));
      done();
      return null;
    },
    [client, done, setComments],
  );
  return { comments, send, edit, remove };
}
