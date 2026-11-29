/**
 * Pure comparison of a routine workout against its planSnapshot (design/S6 §5). Shared by
 * `getPlanChanges` (what the card shows) and `applyPlanChanges` (what gets written).
 */
import {
  DEFAULT_SET_DURATION_SECONDS,
  type GroupRests,
  type ID,
  type PlanChangeItem,
  type PlanGroupSnapshotItem,
  type PlanSnapshotItem,
  type RoutineDayDetail,
  type WorkoutDetail,
  type WorkoutExerciseDetail,
  type WorkoutSet,
} from '../contracts';
import { groupLetter } from '../groups';
import { clampPlannedDuration, formatDurationLabel } from '../plan';

/** A group of the workout as it should end in the day (S8 §3 PlanChangesCard). */
export interface GroupTarget {
  /** Absent: it was built during the workout. */
  plannedGroupId?: ID;
  rests: GroupRests;
  /** In order. Planned members carry their plannedExerciseId; added ones only the workout id. */
  members: { plannedExerciseId?: ID; workoutExerciseId: ID; exerciseId: ID }[];
}

export interface GroupPlanDiff {
  /** Every group the day should have at the end (2+ members each). Empty without a snapshot. */
  targets: GroupTarget[];
  added: ({ exerciseIds: ID[] } & GroupRests)[];
  removed: { plannedGroupId: ID; letter: string; size: number }[];
  restsChanged: {
    plannedGroupId: ID;
    letter: string;
    size: number;
    from: GroupRests;
    to: GroupRests;
  }[];
  membersChanged: { plannedGroupId: ID; letter: string; added: ID[]; removed: ID[] }[];
}

export interface PlanDiff {
  groups: GroupPlanDiff;
  setsChanged: { plannedExerciseId: ID; exerciseId: ID; from: number; to: number }[];
  /** `durationSeconds` is set for timed exercises (then `reps` is only the label, "0:45"). */
  added: {
    workoutExerciseId: ID;
    exerciseId: ID;
    sets: number;
    reps: string;
    durationSeconds?: number;
  }[];
  /** Planned exercises that were removed (or ended with no sets). */
  removed: { plannedExerciseId: ID; exerciseId: ID }[];
  reordered: boolean;
  /** What the day should end up with, in the workout's order. */
  finalOrder: { plannedExerciseId?: ID; workoutExerciseId: ID }[];
}

/** The most repeated reps among completed sets, "10" if there are none. Ties: the first seen. */
export function mostRepeatedReps(sets: WorkoutSet[]): string {
  const counts = new Map<number, number>();
  for (const s of sets) {
    if (s.completed && s.reps !== undefined && s.reps >= 1) {
      counts.set(s.reps, (counts.get(s.reps) ?? 0) + 1);
    }
  }
  let best: { reps: number; count: number } | undefined;
  for (const [reps, count] of counts) if (!best || count > best.count) best = { reps, count };
  return best ? String(best.reps) : '10';
}

/** The most repeated duration among completed timed sets, 0:30 if there are none. */
export function mostRepeatedDuration(sets: WorkoutSet[]): number {
  const counts = new Map<number, number>();
  for (const s of sets) {
    if (s.completed && s.durationSeconds !== undefined) {
      const d = clampPlannedDuration(s.durationSeconds);
      counts.set(d, (counts.get(d) ?? 0) + 1);
    }
  }
  let best: { seconds: number; count: number } | undefined;
  for (const [seconds, count] of counts) if (!best || count > best.count) best = { seconds, count };
  return best ? best.seconds : DEFAULT_SET_DURATION_SECONDS;
}

const bySnapshotOrder = (a: PlanSnapshotItem, b: PlanSnapshotItem): number => a.order - b.order;

const restsOf = (g: GroupRests): GroupRests => ({
  restBetweenExercisesSeconds: g.restBetweenExercisesSeconds,
  restBetweenRoundsSeconds: g.restBetweenRoundsSeconds,
});

const sameRests = (a: GroupRests, b: GroupRests): boolean =>
  a.restBetweenExercisesSeconds === b.restBetweenExercisesSeconds &&
  a.restBetweenRoundsSeconds === b.restBetweenRoundsSeconds;

/**
 * True when the day's planned exercises (and, when the workout recorded them, its groups) are
 * exactly what the snapshots recorded.
 */
export function dayMatchesSnapshot(
  day: RoutineDayDetail | null,
  snapshot: PlanSnapshotItem[],
  groupsSnapshot?: PlanGroupSnapshotItem[],
): boolean {
  if (!day || day.exercises.length !== snapshot.length) return false;
  const expected = [...snapshot].sort(bySnapshotOrder);
  const current = [...day.exercises].sort((a, b) => a.order - b.order);
  const sameExercises = expected.every((item, i) => {
    const p = current[i];
    return (
      p !== undefined &&
      p.id === item.plannedExerciseId &&
      p.exerciseId === item.exerciseId &&
      p.order === item.order &&
      p.plannedSets.length === item.sets
    );
  });
  if (!sameExercises || !groupsSnapshot) return sameExercises;
  if (day.groups.length !== groupsSnapshot.length) return false;
  return groupsSnapshot.every((sg) => {
    const g = day.groups.find((candidate) => candidate.id === sg.plannedGroupId);
    const members = current.filter((p) => p.groupId === sg.plannedGroupId).map((p) => p.id);
    return (
      g !== undefined &&
      sameRests(g, sg) &&
      members.length === sg.memberIds.length &&
      members.every((id, i) => id === sg.memberIds[i])
    );
  });
}

const EMPTY_GROUPS: GroupPlanDiff = {
  targets: [],
  added: [],
  removed: [],
  restsChanged: [],
  membersChanged: [],
};

/**
 * Groups of the workout against the day's groups when it started. `undefined` snapshot (a free
 * workout or one started before v5) reports nothing.
 */
function diffGroups(
  workout: WorkoutDetail,
  snapshot: PlanSnapshotItem[],
  groupsSnapshot: PlanGroupSnapshotItem[] | undefined,
): GroupPlanDiff {
  if (!groupsSnapshot) return EMPTY_GROUPS;
  const planned = new Map(snapshot.map((i) => [i.plannedExerciseId, i]));

  const targets: GroupTarget[] = [];
  for (const wg of workout.groups) {
    const members = workout.exercises
      .filter(
        (e) =>
          e.groupId === wg.id &&
          e.sets.length > 0 &&
          ((e.plannedExerciseId !== undefined && planned.has(e.plannedExerciseId)) ||
            e.origin === 'added'),
      )
      .map((e) => ({
        ...(e.plannedExerciseId !== undefined && planned.has(e.plannedExerciseId)
          ? { plannedExerciseId: e.plannedExerciseId }
          : {}),
        workoutExerciseId: e.id,
        exerciseId: e.exerciseId,
      }));
    if (members.length < 2) continue;
    targets.push({
      ...(wg.plannedGroupId !== undefined ? { plannedGroupId: wg.plannedGroupId } : {}),
      rests: restsOf(wg),
      members,
    });
  }

  // Letters follow the day's order, like the rest of the app.
  const firstOrder = (g: PlanGroupSnapshotItem): number =>
    Math.min(...g.memberIds.map((id) => planned.get(id)?.order ?? Infinity));
  const ordered = [...groupsSnapshot].sort((a, b) => firstOrder(a) - firstOrder(b));

  const diff: GroupPlanDiff = {
    targets,
    added: [],
    removed: [],
    restsChanged: [],
    membersChanged: [],
  };
  for (const [index, sg] of ordered.entries()) {
    const letter = groupLetter(index);
    const target = targets.find((t) => t.plannedGroupId === sg.plannedGroupId);
    if (!target) {
      diff.removed.push({ plannedGroupId: sg.plannedGroupId, letter, size: sg.memberIds.length });
      continue;
    }
    const kept = new Set(target.members.flatMap((m) => m.plannedExerciseId ?? []));
    const added = target.members
      .filter(
        (m) => m.plannedExerciseId === undefined || !sg.memberIds.includes(m.plannedExerciseId),
      )
      .map((m) => m.exerciseId);
    const removed = sg.memberIds
      .filter((id) => !kept.has(id))
      .map((id) => planned.get(id)?.exerciseId ?? '');
    if (added.length > 0 || removed.length > 0) {
      diff.membersChanged.push({ plannedGroupId: sg.plannedGroupId, letter, added, removed });
    }
    if (!sameRests(restsOf(sg), target.rests)) {
      diff.restsChanged.push({
        plannedGroupId: sg.plannedGroupId,
        letter,
        size: sg.memberIds.length,
        from: restsOf(sg),
        to: target.rests,
      });
    }
  }
  for (const target of targets) {
    if (target.plannedGroupId !== undefined) continue;
    diff.added.push({ exerciseIds: target.members.map((m) => m.exerciseId), ...target.rests });
  }
  return diff;
}

export function diffPlan(
  workout: WorkoutDetail,
  snapshot: PlanSnapshotItem[],
  groupsSnapshot?: PlanGroupSnapshotItem[],
): PlanDiff {
  const inSnapshot = new Set(snapshot.map((s) => s.plannedExerciseId));
  const planned = new Map<ID, WorkoutExerciseDetail>();
  const added: PlanDiff['added'] = [];
  const finalOrder: PlanDiff['finalOrder'] = [];
  for (const we of workout.exercises) {
    if (we.sets.length === 0) continue; // nothing left of it: a planned one counts as removed
    if (we.plannedExerciseId !== undefined && inSnapshot.has(we.plannedExerciseId)) {
      planned.set(we.plannedExerciseId, we);
      finalOrder.push({ plannedExerciseId: we.plannedExerciseId, workoutExerciseId: we.id });
    } else if (we.origin === 'added') {
      const timed =
        we.plannedSetDurations !== undefined ||
        we.sets.some((s) => s.durationSeconds !== undefined);
      const durationSeconds = timed ? mostRepeatedDuration(we.sets) : undefined;
      added.push({
        workoutExerciseId: we.id,
        exerciseId: we.exerciseId,
        sets: we.sets.length,
        reps:
          durationSeconds !== undefined
            ? formatDurationLabel(durationSeconds)
            : mostRepeatedReps(we.sets),
        ...(durationSeconds !== undefined ? { durationSeconds } : {}),
      });
      finalOrder.push({ workoutExerciseId: we.id });
    }
  }

  const ordered = [...snapshot].sort(bySnapshotOrder);
  const setsChanged = ordered.flatMap((item) => {
    const to = planned.get(item.plannedExerciseId)?.sets.length;
    return to !== undefined && to !== item.sets
      ? [
          {
            plannedExerciseId: item.plannedExerciseId,
            exerciseId: item.exerciseId,
            from: item.sets,
            to,
          },
        ]
      : [];
  });
  const removed = ordered
    .filter((i) => !planned.has(i.plannedExerciseId))
    .map((i) => ({ plannedExerciseId: i.plannedExerciseId, exerciseId: i.exerciseId }));

  const keptInSnapshot = ordered.map((i) => i.plannedExerciseId).filter((id) => planned.has(id));
  const keptInWorkout = finalOrder.flatMap((f) =>
    f.plannedExerciseId ? [f.plannedExerciseId] : [],
  );
  const reordered = keptInSnapshot.some((id, i) => id !== keptInWorkout[i]);

  return {
    setsChanged,
    added,
    removed,
    reordered,
    finalOrder,
    groups: diffGroups(workout, snapshot, groupsSnapshot),
  };
}

export function hasChanges(diff: PlanDiff): boolean {
  return (
    diff.setsChanged.length > 0 ||
    diff.added.length > 0 ||
    diff.removed.length > 0 ||
    diff.reordered ||
    diff.groups.added.length > 0 ||
    diff.groups.removed.length > 0 ||
    diff.groups.restsChanged.length > 0 ||
    diff.groups.membersChanged.length > 0
  );
}

/** The card's lines, in S6's order: sets, added, removed, order. */
export function planChangeItems(
  diff: PlanDiff,
  nameOf: (exerciseId: ID) => string,
): PlanChangeItem[] {
  return [
    ...diff.setsChanged.map((c): PlanChangeItem => ({
      kind: 'setsChanged',
      plannedExerciseId: c.plannedExerciseId,
      exerciseName: nameOf(c.exerciseId),
      from: c.from,
      to: c.to,
    })),
    ...diff.added.map((a): PlanChangeItem => ({
      kind: 'added',
      exerciseId: a.exerciseId,
      exerciseName: nameOf(a.exerciseId),
      sets: a.sets,
      reps: a.reps,
    })),
    ...diff.removed.map((r): PlanChangeItem => ({
      kind: 'removed',
      plannedExerciseId: r.plannedExerciseId,
      exerciseName: nameOf(r.exerciseId),
    })),
    ...(diff.reordered ? [{ kind: 'reordered' } as const] : []),
    ...diff.groups.added.map((g): PlanChangeItem => ({
      kind: 'groupAdded',
      exerciseNames: g.exerciseIds.map(nameOf),
      restBetweenExercisesSeconds: g.restBetweenExercisesSeconds,
      restBetweenRoundsSeconds: g.restBetweenRoundsSeconds,
    })),
    ...diff.groups.removed.map((g): PlanChangeItem => ({ kind: 'groupRemoved', ...g })),
    ...diff.groups.restsChanged.map((g): PlanChangeItem => ({ kind: 'groupRestsChanged', ...g })),
    ...diff.groups.membersChanged.map((g): PlanChangeItem => ({
      kind: 'groupMembersChanged',
      plannedGroupId: g.plannedGroupId,
      letter: g.letter,
      added: g.added.map(nameOf),
      removed: g.removed.map(nameOf),
    })),
  ];
}
