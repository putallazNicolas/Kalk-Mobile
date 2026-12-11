import { listWorkoutComments, type WorkoutCommentView } from '@gym/core';
import { useEffect, useRef } from 'react';

import { useRepositories } from '../../data/DataProvider';
import { useAsync } from '../../data/useAsync';

export interface StudentComments {
  comments: WorkoutCommentView[];
  /** Ids that were unread when they showed up: they carry «Nuevo» during this visit. */
  newIds: ReadonlySet<string>;
}

const NONE: StudentComments = { comments: [], newIds: new Set() };

/** How often an open screen looks again for a comment the sync pulled meanwhile. */
const RECHECK_MS = 15_000;

/**
 * The coach comments of one workout, oldest first (several coaches can comment). The unread ones
 * are marked read as soon as they are loaded, i.e. shown, and remembered as new for this visit. An
 * open screen looks again every 15 s: a comment that arrives meanwhile shows up with «Nuevo».
 */
export function useStudentComments(workoutId: string): StudentComments {
  const repos = useRepositories();
  const fresh = useRef(new Set<string>());
  const last = useRef<StudentComments | null>(null);
  const loaded = useAsync<StudentComments>(async () => {
    const comments = await listWorkoutComments(repos, workoutId);
    const unread = comments.filter((c) => c.unread);
    await Promise.all(unread.map((c) => repos.comments.markRead(c.id).catch(() => undefined)));
    for (const c of unread) fresh.current.add(c.id);
    // Same answer as the last look: hand back the same object so nothing below re-renders.
    const before = last.current;
    const same =
      before !== null &&
      before.newIds.size === fresh.current.size &&
      before.comments.length === comments.length &&
      comments.every(
        (c, i) =>
          before.comments[i]?.id === c.id &&
          before.comments[i]?.updatedAt === c.updatedAt &&
          before.newIds.has(c.id) === fresh.current.has(c.id),
      );
    if (same) return before;
    last.current = { comments, newIds: new Set(fresh.current) };
    return last.current;
  }, [repos, workoutId]);
  const { reload } = loaded;
  useEffect(() => {
    const timer = setInterval(reload, RECHECK_MS);
    return () => clearInterval(timer);
  }, [reload]);
  return loaded.data ?? NONE;
}
