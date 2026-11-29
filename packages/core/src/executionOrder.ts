import type { ExecutionOrderFn, ExecutionStep, ID } from './contracts';
import { groupLabels } from './groups';

/**
 * The order in which the sets of a workout are done (S8 §2), as a pure function: the focus of
 * Entrenando, the RestTimer and the rest notification all read it.
 *
 * - Ungrouped exercises: their sets in order, resting `restSeconds ?? defaultRestSeconds` ("set").
 * - A group sits where its first member is, round by round: A1, A2, …, An, back to A1. Rounds =
 *   the most sets of any member; a member with no set in a round is skipped in it. After a member
 *   that is not the last one present in the round rests `restBetweenExercisesSeconds`
 *   ("exercise"); after the last one present (and so after the whole group) rests
 *   `restBetweenRoundsSeconds` ("round"). Own `restSeconds` is ignored while grouped.
 * - Skipped exercises are left out; completed sets are included (the caller looks for the first
 *   pending step).
 */
export const executionOrder: ExecutionOrderFn = (workout, options) => {
  const exercises = [...workout.exercises].sort((a, b) => a.order - b.order);
  const groupById = new Map(workout.groups.map((g) => [g.id, g]));
  const labels = new Map(groupLabels(exercises, workout.groups).map((l) => [l.groupId, l]));
  const setsOf = (e: (typeof exercises)[number]) =>
    [...e.sets].sort((a, b) => a.setIndex - b.setIndex);

  const steps: ExecutionStep[] = [];
  const done = new Set<ID>();
  for (const exercise of exercises) {
    if (done.has(exercise.id)) continue;
    const group = exercise.groupId === undefined ? undefined : groupById.get(exercise.groupId);
    const info = group ? labels.get(group.id) : undefined;
    if (!group || !info) {
      done.add(exercise.id);
      if (exercise.skipped) continue;
      const seconds = exercise.restSeconds ?? options.defaultRestSeconds;
      for (const set of setsOf(exercise)) {
        steps.push({
          workoutExerciseId: exercise.id,
          setId: set.id,
          setIndex: set.setIndex,
          restAfter: { seconds, reason: 'set' },
        });
      }
      continue;
    }

    const members = exercises.filter((e) => e.groupId === group.id);
    for (const m of members) done.add(m.id);
    const active = members.filter((m) => !m.skipped).map((m) => ({ exercise: m, sets: setsOf(m) }));
    const rounds = Math.max(0, ...active.map((m) => m.sets.length));
    for (let round = 1; round <= rounds; round++) {
      const present = active.filter((m) => m.sets.length >= round);
      present.forEach((member, i) => {
        const set = member.sets[round - 1];
        if (!set) return;
        const last = i === present.length - 1;
        steps.push({
          workoutExerciseId: member.exercise.id,
          setId: set.id,
          setIndex: set.setIndex,
          round,
          rounds,
          groupId: group.id,
          groupLabel: info.memberLabels[member.exercise.id] ?? info.letter,
          restAfter: last
            ? { seconds: group.restBetweenRoundsSeconds, reason: 'round' }
            : { seconds: group.restBetweenExercisesSeconds, reason: 'exercise' },
        });
      });
    }
  }
  return steps;
};
