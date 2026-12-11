import { listWorkoutComments, workoutsWithUnreadComments, type Repositories } from '@gym/core';

import { firstNameOf } from './names';

/**
 * «Lucía comentó» for Hoy's history (design/P8): by workout id, who left comments the student has
 * not opened yet. «Lucía y Martín comentaron» when two coaches did.
 */
export async function commentersByWorkout(
  repos: Repositories,
  workoutIds: readonly string[],
): Promise<Record<string, string>> {
  const unread = await workoutsWithUnreadComments(repos, workoutIds);
  const out: Record<string, string> = {};
  for (const id of unread) {
    const names = [
      ...new Set(
        (await listWorkoutComments(repos, id))
          .filter((c) => c.unread)
          .map((c) => firstNameOf(c.authorName)),
      ),
    ];
    out[id] =
      names.length === 1
        ? `${names[0]} comentó`
        : `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]} comentaron`;
  }
  return out;
}
