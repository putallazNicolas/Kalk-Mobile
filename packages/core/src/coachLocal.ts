import type { ID, Repositories, Routine, RoutineListItem, WorkoutComment } from './contracts';

/**
 * Copies a coach's program as the student's own (S12 «Duplicar como rutina mía»): a deep copy named
 * "<name> (copia)", inactive, authored by the owner (no coach behind it), so it is fully editable.
 * The original stays as it was.
 */
export async function duplicateAsMine(repos: Repositories, routineId: ID): Promise<Routine> {
  return repos.routines.duplicate(routineId);
}

/**
 * «Programa nuevo» (S12 P-5a): assigned programs (read-only, written by a coach) the student has
 * not started: not active, not archived, never trained and not training now. `dismissedIds` are the
 * ones the student sent away from the card (kept by the app, per device).
 */
export async function listNewPrograms(
  repos: Repositories,
  options: { dismissedIds?: readonly ID[] } = {},
): Promise<RoutineListItem[]> {
  const dismissed = new Set(options.dismissedIds ?? []);
  const inProgress = await repos.workouts.getInProgress();
  const candidates = (await repos.routines.list()).filter(
    (r) => r.readOnly === true && !r.isActive && !r.archived && !dismissed.has(r.id),
  );
  const fresh: RoutineListItem[] = [];
  for (const routine of candidates) {
    if (inProgress?.routineId === routine.id) continue;
    if ((await repos.workouts.getLastFinishedForRoutine(routine.id)) !== null) continue;
    fresh.push(routine);
  }
  // Newest assignment first.
  return fresh.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
}

export interface WorkoutCommentView extends WorkoutComment {
  /** The student has not opened it yet (no `readAt`). */
  unread: boolean;
}

/** The coach's live comments on a workout, oldest first, each with its unread flag. */
export async function listWorkoutComments(
  repos: Repositories,
  workoutId: ID,
): Promise<WorkoutCommentView[]> {
  const comments = await repos.comments.listByWorkout(workoutId);
  return comments.map((c) => ({ ...c, unread: c.readAt === undefined }));
}

/** Which of `workoutIds` have a coach comment not read yet (the dot in Hoy's history). */
export async function workoutsWithUnreadComments(
  repos: Repositories,
  workoutIds: readonly ID[],
): Promise<Set<ID>> {
  const lists = await Promise.all(workoutIds.map((id) => repos.comments.listByWorkout(id)));
  return new Set(workoutIds.filter((_, i) => lists[i]!.some((c) => c.readAt === undefined)));
}
