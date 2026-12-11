import type {
  PlanGroupSnapshotItem,
  PlanSnapshotItem,
  WorkoutDetail,
  WorkoutExerciseDetail,
  WorkoutGroup,
} from './contracts';
import { computePlanDiff } from './planDiff';
import { computeWorkoutDigest } from './sync/digest';

const T = '2026-12-10T10:00:00.000Z';

interface Spec {
  id: string;
  exerciseId?: string;
  /** Planned reps per set (also the plan's set count). */
  plan: string[];
  /** Done per set: reps (+ weight), or null when left pending. Default: every planned set done as planned. */
  done?: ({ reps?: number; weightKg?: number; durationSeconds?: number } | null)[];
  skipped?: boolean;
  origin?: 'planned' | 'added';
  groupId?: string;
  durations?: number[];
}

function build(
  specs: Spec[],
  over: Partial<WorkoutDetail> = {},
  groups: WorkoutGroup[] = [],
): WorkoutDetail {
  const exercises: WorkoutExerciseDetail[] = specs.map((s, order) => {
    const done = s.done ?? s.plan.map((reps) => ({ reps: Number(reps.split('-')[0]) || 5 }));
    return {
      id: `we-${s.id}`,
      workoutId: 'w1',
      exerciseId: s.exerciseId ?? `ex-${s.id}`,
      order,
      origin: s.origin ?? 'planned',
      ...(s.origin === 'added' ? {} : { plannedExerciseId: s.id }),
      ...(s.groupId ? { groupId: s.groupId } : {}),
      plannedSets: s.plan.length,
      plannedReps: s.plan[0] ?? '',
      plannedSetReps: s.plan,
      ...(s.durations ? { plannedSetDurations: s.durations } : {}),
      skipped: s.skipped === true,
      sets: done.map((d, i) => ({
        id: `s-${s.id}-${i}`,
        workoutExerciseId: `we-${s.id}`,
        setIndex: i,
        source: i < s.plan.length ? 'planned' : 'added',
        completed: d !== null,
        ...(d ?? {}),
      })),
    };
  });
  return {
    id: 'w1',
    kind: 'routine',
    name: 'Día A',
    startedAt: T,
    ownerId: 'u',
    createdBy: 'u',
    exercises,
    groups,
    ...over,
  };
}

const snapshotOf = (specs: Spec[]): PlanSnapshotItem[] =>
  specs
    .filter((s) => s.origin !== 'added')
    .map((s, order) => ({
      plannedExerciseId: s.id,
      exerciseId: s.exerciseId ?? `ex-${s.id}`,
      order,
      sets: s.plan.length,
    }));

/** A workout of `planned` that started from exactly that plan. */
const workoutOf = (planned: Spec[], actual: Spec[] = planned, groups: WorkoutGroup[] = []) =>
  build(actual, { planSnapshot: snapshotOf(planned), planGroupsSnapshot: [] }, groups);

const PLAN: Spec[] = [
  { id: 'a', plan: ['5', '5', '5'] },
  { id: 'b', plan: ['8-10', '8-10'] },
];

describe('computePlanDiff', () => {
  it('is undefined without a plan (free workout or no snapshot)', () => {
    expect(computePlanDiff(build(PLAN, { kind: 'free' }))).toBeUndefined();
    expect(computePlanDiff(build(PLAN))).toBeUndefined();
  });

  it('an identical workout has an empty diff', () => {
    expect(computePlanDiff(workoutOf(PLAN))).toEqual({
      addedExercises: [],
      removedExercises: [],
      skippedExercises: [],
      swappedExercises: [],
      sets: [],
      reordered: false,
      groupsChanged: false,
      asPlanned: true,
    });
  });

  it('reports an added exercise', () => {
    const diff = computePlanDiff(
      workoutOf(PLAN, [...PLAN, { id: 'c', plan: ['10'], origin: 'added' }]),
    );
    expect(diff?.addedExercises).toEqual([{ workoutExerciseId: 'we-c', exerciseId: 'ex-c' }]);
    expect(diff?.asPlanned).toBe(false);
  });

  it('reports a removed exercise', () => {
    const diff = computePlanDiff(workoutOf(PLAN, [PLAN[0]!]));
    expect(diff?.removedExercises).toEqual([{ plannedExerciseId: 'b', exerciseId: 'ex-b' }]);
    expect(diff?.sets).toEqual([]);
    expect(diff?.asPlanned).toBe(false);
  });

  it('reports a swapped exercise (same planned slot, another exercise)', () => {
    const diff = computePlanDiff(workoutOf(PLAN, [PLAN[0]!, { ...PLAN[1]!, exerciseId: 'ex-z' }]));
    expect(diff?.swappedExercises).toEqual([{ plannedExerciseId: 'b', from: 'ex-b', to: 'ex-z' }]);
    expect(diff?.removedExercises).toEqual([]);
    expect(diff?.asPlanned).toBe(false);
  });

  it('reports a skipped exercise without counting its sets as missing', () => {
    const diff = computePlanDiff(
      workoutOf(PLAN, [PLAN[0]!, { ...PLAN[1]!, skipped: true, done: [null, null] }]),
    );
    expect(diff?.skippedExercises).toEqual([{ plannedExerciseId: 'b', exerciseId: 'ex-b' }]);
    expect(diff?.sets).toEqual([]);
  });

  it('reports an extra set and sets left undone', () => {
    const extra = computePlanDiff(
      workoutOf(PLAN, [
        { ...PLAN[0]!, done: [{ reps: 5 }, { reps: 5 }, { reps: 5 }, { reps: 5 }] },
        PLAN[1]!,
      ]),
    );
    expect(extra?.sets).toEqual([
      expect.objectContaining({ plannedExerciseId: 'a', added: 1, missing: 0 }),
    ]);
    const fewer = computePlanDiff(
      workoutOf(PLAN, [{ ...PLAN[0]!, done: [{ reps: 5 }, { reps: 5 }, null] }, PLAN[1]!]),
    );
    expect(fewer?.sets).toEqual([
      expect.objectContaining({ plannedExerciseId: 'a', added: 0, missing: 1 }),
    ]);
  });

  it('reports reps outside the plan: a number, a range; never AMRAP or free text', () => {
    const diff = computePlanDiff(
      workoutOf(
        [
          { id: 'a', plan: ['5', '5', '5'] },
          { id: 'b', plan: ['8-10', '8-10', '8-10'] },
          { id: 'c', plan: ['AMRAP', 'al fallo'] },
        ],
        [
          { id: 'a', plan: ['5', '5', '5'], done: [{ reps: 5 }, { reps: 4 }, { reps: 6 }] },
          {
            id: 'b',
            plan: ['8-10', '8-10', '8-10'],
            done: [{ reps: 8 }, { reps: 7 }, { reps: 11 }],
          },
          { id: 'c', plan: ['AMRAP', 'al fallo'], done: [{ reps: 30 }, { reps: 1 }] },
        ],
      ),
    );
    expect(diff?.sets.map((s) => [s.plannedExerciseId, s.repsChanged])).toEqual([
      [
        'a',
        [
          { setIndex: 1, planned: '5', done: '4' },
          { setIndex: 2, planned: '5', done: '6' },
        ],
      ],
      [
        'b',
        [
          { setIndex: 1, planned: '8-10', done: '7' },
          { setIndex: 2, planned: '8-10', done: '11' },
        ],
      ],
    ]);
  });

  it('reports a different duration on a timed set', () => {
    const timed: Spec = { id: 't', plan: ['', ''], durations: [30, 30] };
    const diff = computePlanDiff(
      workoutOf([timed], [{ ...timed, done: [{ durationSeconds: 30 }, { durationSeconds: 20 }] }]),
    );
    expect(diff?.sets[0]?.durationChanged).toEqual([{ setIndex: 1, planned: '30', done: '20' }]);
    expect(diff?.sets[0]?.repsChanged).toEqual([]);
  });

  it('reports a heavier weight against the coach plan, only where one is planned', () => {
    const w = workoutOf(PLAN, [
      {
        ...PLAN[0]!,
        done: [
          { reps: 5, weightKg: 100 },
          { reps: 5, weightKg: 105 },
          { reps: 5, weightKg: 100 },
        ],
      },
      {
        ...PLAN[1]!,
        done: [
          { reps: 8, weightKg: 40 },
          { reps: 8, weightKg: 40 },
        ],
      },
    ]);
    const day = {
      exercises: [
        { id: 'a', plannedSets: [{ weightKg: 100 }, { weightKg: 100 }, { weightKg: 100 }] },
        { id: 'b', plannedSets: [{}, {}] },
      ],
    };
    expect(computePlanDiff(w, day)?.sets).toEqual([
      expect.objectContaining({
        plannedExerciseId: 'a',
        weightChanged: [{ setIndex: 1, planned: '100', done: '105' }],
      }),
    ]);
    // no planned weights: nothing to compare
    expect(computePlanDiff(w)?.sets).toEqual([]);
  });

  it('reports a different order', () => {
    const diff = computePlanDiff(workoutOf(PLAN, [PLAN[1]!, PLAN[0]!]));
    expect(diff?.reordered).toBe(true);
    expect(diff?.asPlanned).toBe(false);
  });

  it('reports a superset built or broken during the workout', () => {
    const groupSnapshot: PlanGroupSnapshotItem[] = [
      {
        plannedGroupId: 'pg',
        memberIds: ['a', 'b'],
        restBetweenExercisesSeconds: 0,
        restBetweenRoundsSeconds: 90,
      },
    ];
    const grouped = (members: string[], rounds: number): WorkoutDetail => ({
      ...build(
        PLAN.map((s) => ({ ...s, ...(members.includes(s.id) ? { groupId: 'wg' } : {}) })),
        { planSnapshot: snapshotOf(PLAN), planGroupsSnapshot: groupSnapshot },
        members.length > 0
          ? [
              {
                id: 'wg',
                workoutId: 'w1',
                plannedGroupId: 'pg',
                restBetweenExercisesSeconds: 0,
                restBetweenRoundsSeconds: rounds,
                createdAt: T,
                updatedAt: T,
              },
            ]
          : [],
      ),
    });
    expect(computePlanDiff(grouped(['a', 'b'], 90))?.groupsChanged).toBe(false);
    expect(computePlanDiff(grouped(['a', 'b'], 120))?.groupsChanged).toBe(true);
    expect(computePlanDiff(grouped([], 90))?.groupsChanged).toBe(true);
  });
});

describe('WorkoutDigest v2', () => {
  const digestOf = (w: WorkoutDetail) =>
    computeWorkoutDigest({
      workout: w,
      workoutExercises: w.exercises.map(({ sets: _sets, ...we }) => we),
      workoutGroups: w.groups,
      workoutSets: w.exercises.flatMap((e) => e.sets),
      workoutSetAccessories: [],
      exercises: [],
    });

  it('has version 2 and carries planDiff for a routine workout with a plan', () => {
    const digest = digestOf(workoutOf(PLAN, [PLAN[0]!]));
    expect(digest.version).toBe(2);
    expect(digest.planDiff?.removedExercises).toEqual([
      { plannedExerciseId: 'b', exerciseId: 'ex-b' },
    ]);
  });

  it('has no planDiff without a plan, and a v1 digest (no planDiff) is still a valid digest', () => {
    const digest = digestOf(build(PLAN, { kind: 'free' }));
    expect('planDiff' in digest).toBe(false);
    const v1: typeof digest = { ...digest, version: 1 };
    expect(v1.version).toBe(1);
  });
});
