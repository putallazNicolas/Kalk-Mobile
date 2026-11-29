import type {
  ExecutionStep,
  WorkoutDetail,
  WorkoutExerciseDetail,
  WorkoutGroup,
  WorkoutSet,
} from './contracts';
import { executionOrder } from './executionOrder';
import { groupKind, groupLabels, groupLetter } from './groups';

const DEFAULT_REST = 120;

interface ExerciseSpec {
  id: string;
  sets: number;
  groupId?: string;
  restSeconds?: number;
  skipped?: boolean;
  completed?: number;
  /** Timed exercise: sets carry durationSeconds instead of reps. */
  timed?: boolean;
}

function makeGroup(id: string, between = 60, rounds = 180): WorkoutGroup {
  return {
    id,
    workoutId: 'w',
    restBetweenExercisesSeconds: between,
    restBetweenRoundsSeconds: rounds,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function makeWorkout(
  specs: ExerciseSpec[],
  groups: WorkoutGroup[] = [],
): Pick<WorkoutDetail, 'exercises' | 'groups'> {
  const exercises = specs.map((spec, order): WorkoutExerciseDetail => {
    const sets = Array.from({ length: spec.sets }, (_, i): WorkoutSet => {
      const done = i < (spec.completed ?? 0);
      return {
        id: `${spec.id}-s${i}`,
        workoutExerciseId: spec.id,
        setIndex: i,
        source: 'planned',
        ...(spec.timed ? { durationSeconds: 30 } : { reps: 10 }),
        completed: done,
      };
    });
    return {
      id: spec.id,
      workoutId: 'w',
      exerciseId: `ex-${spec.id}`,
      ...(spec.groupId ? { groupId: spec.groupId } : {}),
      order,
      origin: 'planned',
      plannedSets: spec.sets,
      plannedReps: '10',
      plannedSetReps: sets.map(() => '10'),
      ...(spec.restSeconds !== undefined ? { restSeconds: spec.restSeconds } : {}),
      skipped: spec.skipped ?? false,
      sets,
    };
  });
  return { exercises, groups };
}

const run = (workout: Pick<WorkoutDetail, 'exercises' | 'groups'>) =>
  executionOrder(workout, { defaultRestSeconds: DEFAULT_REST });

/** "A1:0" style trace: label or exercise id and set index. */
const trace = (steps: ExecutionStep[]) =>
  steps.map((s) => `${s.groupLabel ?? s.workoutExerciseId}:${s.setIndex}`);
const rests = (steps: ExecutionStep[]) =>
  steps.map((s) => `${s.restAfter.seconds}/${s.restAfter.reason}`);

describe('executionOrder', () => {
  it('has no steps for an empty workout', () => {
    expect(run({ exercises: [], groups: [] })).toEqual([]);
  });

  describe('ungrouped exercises', () => {
    it('lists their sets in order with the exercise rest or the default ("set")', () => {
      const steps = run(
        makeWorkout([
          { id: 'x', sets: 2, restSeconds: 90 },
          { id: 'y', sets: 2 },
        ]),
      );
      expect(trace(steps)).toEqual(['x:0', 'x:1', 'y:0', 'y:1']);
      expect(rests(steps)).toEqual(['90/set', '90/set', '120/set', '120/set']);
      expect(steps.every((s) => s.round === undefined && s.groupId === undefined)).toBe(true);
    });

    it('keeps 0 as a rest of its own (not the default)', () => {
      const steps = run(makeWorkout([{ id: 'x', sets: 1, restSeconds: 0 }]));
      expect(steps[0]?.restAfter).toEqual({ seconds: 0, reason: 'set' });
    });

    it('carries setId and setIndex, ordered by setIndex even if the array is not', () => {
      const workout = makeWorkout([{ id: 'x', sets: 3 }]);
      workout.exercises[0]!.sets.reverse();
      const steps = run(workout);
      expect(steps.map((s) => [s.setId, s.setIndex])).toEqual([
        ['x-s0', 0],
        ['x-s1', 1],
        ['x-s2', 2],
      ]);
    });

    it('leaves skipped exercises out and includes completed sets', () => {
      const steps = run(
        makeWorkout([
          { id: 'x', sets: 2, completed: 2 },
          { id: 'y', sets: 2, skipped: true },
          { id: 'z', sets: 1 },
        ]),
      );
      expect(trace(steps)).toEqual(['x:0', 'x:1', 'z:0']);
    });

    it('an exercise without sets gives no steps', () => {
      expect(run(makeWorkout([{ id: 'x', sets: 0 }]))).toEqual([]);
    });

    it('follows `order`, not the array order', () => {
      const workout = makeWorkout([
        { id: 'x', sets: 1 },
        { id: 'y', sets: 1 },
      ]);
      workout.exercises.reverse();
      expect(trace(run(workout))).toEqual(['x:0', 'y:0']);
    });
  });

  describe('a superset (2 members)', () => {
    const g = makeGroup('g', 60, 180);

    it('goes A1, A2, A1, A2 by round with the right rests', () => {
      const steps = run(
        makeWorkout(
          [
            { id: 'a', sets: 3, groupId: 'g', restSeconds: 999 },
            { id: 'b', sets: 3, groupId: 'g', restSeconds: 999 },
          ],
          [g],
        ),
      );
      expect(trace(steps)).toEqual(['A1:0', 'A2:0', 'A1:1', 'A2:1', 'A1:2', 'A2:2']);
      expect(steps.map((s) => s.workoutExerciseId)).toEqual(['a', 'b', 'a', 'b', 'a', 'b']);
      expect(rests(steps)).toEqual([
        '60/exercise',
        '180/round',
        '60/exercise',
        '180/round',
        '60/exercise',
        '180/round', // after the whole group
      ]);
      expect(steps.map((s) => [s.round, s.rounds])).toEqual([
        [1, 3],
        [1, 3],
        [2, 3],
        [2, 3],
        [3, 3],
        [3, 3],
      ]);
      expect(steps.every((s) => s.groupId === 'g')).toBe(true);
    });

    it('ignores the own restSeconds of its members', () => {
      const steps = run(
        makeWorkout(
          [
            { id: 'a', sets: 1, groupId: 'g', restSeconds: 5 },
            { id: 'b', sets: 1, groupId: 'g', restSeconds: 7 },
          ],
          [g],
        ),
      );
      expect(rests(steps)).toEqual(['60/exercise', '180/round']);
    });

    it('with uneven sets the rounds are the maximum and the short member is skipped late', () => {
      const steps = run(
        makeWorkout(
          [
            { id: 'a', sets: 3, groupId: 'g' },
            { id: 'b', sets: 1, groupId: 'g' },
          ],
          [g],
        ),
      );
      expect(trace(steps)).toEqual(['A1:0', 'A2:0', 'A1:1', 'A1:2']);
      // A1 is the last present in rounds 2 and 3: a "round" rest, not an "exercise" one
      expect(rests(steps)).toEqual(['60/exercise', '180/round', '180/round', '180/round']);
      expect(steps.map((s) => s.rounds)).toEqual([3, 3, 3, 3]);
      expect(steps.map((s) => s.round)).toEqual([1, 1, 2, 3]);
    });

    it('with the first member shorter, the second one closes the late rounds', () => {
      const steps = run(
        makeWorkout(
          [
            { id: 'a', sets: 1, groupId: 'g' },
            { id: 'b', sets: 3, groupId: 'g' },
          ],
          [g],
        ),
      );
      expect(trace(steps)).toEqual(['A1:0', 'A2:0', 'A2:1', 'A2:2']);
      expect(rests(steps)).toEqual(['60/exercise', '180/round', '180/round', '180/round']);
    });

    it('rests of 0 stay 0 (the focus moves on directly)', () => {
      const steps = run(
        makeWorkout(
          [
            { id: 'a', sets: 2, groupId: 'g' },
            { id: 'b', sets: 2, groupId: 'g' },
          ],
          [makeGroup('g', 0, 0)],
        ),
      );
      expect(rests(steps)).toEqual(['0/exercise', '0/round', '0/exercise', '0/round']);
    });

    it('a skipped member leaves the round; the remaining one is the last present', () => {
      const steps = run(
        makeWorkout(
          [
            { id: 'a', sets: 2, groupId: 'g', skipped: true },
            { id: 'b', sets: 2, groupId: 'g' },
          ],
          [g],
        ),
      );
      expect(trace(steps)).toEqual(['A2:0', 'A2:1']);
      expect(rests(steps)).toEqual(['180/round', '180/round']);
      expect(steps.map((s) => s.rounds)).toEqual([2, 2]);
    });

    it('a group whose members are all skipped gives no steps', () => {
      const steps = run(
        makeWorkout(
          [
            { id: 'a', sets: 2, groupId: 'g', skipped: true },
            { id: 'b', sets: 2, groupId: 'g', skipped: true },
          ],
          [g],
        ),
      );
      expect(steps).toEqual([]);
    });

    it('includes completed sets in their round position', () => {
      const steps = run(
        makeWorkout(
          [
            { id: 'a', sets: 2, groupId: 'g', completed: 1 },
            { id: 'b', sets: 2, groupId: 'g' },
          ],
          [g],
        ),
      );
      expect(trace(steps)).toEqual(['A1:0', 'A2:0', 'A1:1', 'A2:1']);
    });
  });

  describe('circuits (3 to 6 members)', () => {
    it.each([3, 4, 5, 6])('a group of %i goes member by member, round by round', (size) => {
      const specs = Array.from({ length: size }, (_, i) => ({
        id: `m${i}`,
        sets: 2,
        groupId: 'g',
      }));
      const steps = run(makeWorkout(specs, [makeGroup('g', 30, 120)]));
      expect(steps).toHaveLength(size * 2);
      const labels = Array.from({ length: size }, (_, i) => `A${i + 1}`);
      expect(steps.map((s) => s.groupLabel)).toEqual([...labels, ...labels]);
      expect(steps.map((s) => s.round)).toEqual([...Array(size).fill(1), ...Array(size).fill(2)]);
      const roundOfRests = [...Array(size - 1).fill('30/exercise'), '120/round'];
      expect(rests(steps)).toEqual([...roundOfRests, ...roundOfRests]);
    });

    it('a circuit with uneven sets drops members from the late rounds', () => {
      const steps = run(
        makeWorkout(
          [
            { id: 'a', sets: 3, groupId: 'g' },
            { id: 'b', sets: 1, groupId: 'g' },
            { id: 'c', sets: 2, groupId: 'g' },
          ],
          [makeGroup('g', 20, 100)],
        ),
      );
      expect(trace(steps)).toEqual(['A1:0', 'A2:0', 'A3:0', 'A1:1', 'A3:1', 'A1:2']);
      expect(rests(steps)).toEqual([
        '20/exercise',
        '20/exercise',
        '100/round',
        '20/exercise',
        '100/round',
        '100/round',
      ]);
      expect(steps.map((s) => s.round)).toEqual([1, 1, 1, 2, 2, 3]);
    });

    it('mixes reps and timed members without changing the order', () => {
      const steps = run(
        makeWorkout(
          [
            { id: 'a', sets: 2, groupId: 'g' },
            { id: 'plank', sets: 2, groupId: 'g', timed: true },
            { id: 'c', sets: 2, groupId: 'g' },
          ],
          [makeGroup('g')],
        ),
      );
      expect(trace(steps)).toEqual(['A1:0', 'A2:0', 'A3:0', 'A1:1', 'A2:1', 'A3:1']);
    });
  });

  describe('mixing groups and ungrouped exercises', () => {
    it('keeps ungrouped exercises before and after, and groups where their first member is', () => {
      const steps = run(
        makeWorkout(
          [
            { id: 'warm', sets: 1, restSeconds: 45 },
            { id: 'a', sets: 2, groupId: 'g1' },
            { id: 'b', sets: 2, groupId: 'g1' },
            { id: 'mid', sets: 1 },
            { id: 'c', sets: 1, groupId: 'g2' },
            { id: 'd', sets: 1, groupId: 'g2' },
            { id: 'cool', sets: 1, restSeconds: 0 },
          ],
          [makeGroup('g1', 10, 20), makeGroup('g2', 30, 40)],
        ),
      );
      expect(trace(steps)).toEqual([
        'warm:0',
        'A1:0',
        'A2:0',
        'A1:1',
        'A2:1',
        'mid:0',
        'B1:0',
        'B2:0',
        'cool:0',
      ]);
      expect(rests(steps)).toEqual([
        '45/set',
        '10/exercise',
        '20/round',
        '10/exercise',
        '20/round',
        '120/set',
        '30/exercise',
        '40/round',
        '0/set',
      ]);
    });

    it('labels groups A, B, C… by order and members 1, 2, 3… by position', () => {
      const workout = makeWorkout(
        [
          { id: 'a', sets: 1, groupId: 'g1' },
          { id: 'b', sets: 1, groupId: 'g1' },
          { id: 'c', sets: 1, groupId: 'g2' },
          { id: 'd', sets: 1, groupId: 'g2' },
          { id: 'e', sets: 1, groupId: 'g2' },
        ],
        [makeGroup('g2'), makeGroup('g1')], // the array order of the groups does not matter
      );
      expect(run(workout).map((s) => s.groupLabel)).toEqual(['A1', 'A2', 'B1', 'B2', 'B3']);
    });

    it('a skipped member keeps its number, so labels stay stable', () => {
      const steps = run(
        makeWorkout(
          [
            { id: 'a', sets: 1, groupId: 'g', skipped: true },
            { id: 'b', sets: 1, groupId: 'g' },
            { id: 'c', sets: 1, groupId: 'g' },
          ],
          [makeGroup('g')],
        ),
      );
      expect(steps.map((s) => s.groupLabel)).toEqual(['A2', 'A3']);
    });

    it('treats an exercise whose group is not in the list as ungrouped', () => {
      const steps = run(makeWorkout([{ id: 'x', sets: 1, groupId: 'gone', restSeconds: 30 }]));
      expect(steps).toEqual([
        {
          workoutExerciseId: 'x',
          setId: 'x-s0',
          setIndex: 0,
          restAfter: { seconds: 30, reason: 'set' },
        },
      ]);
    });
  });

  describe('sets added or removed in the middle of the workout', () => {
    const g = makeGroup('g', 60, 180);

    it('"+ Serie" on one member adds a round and the others skip it', () => {
      const workout = makeWorkout(
        [
          { id: 'a', sets: 2, groupId: 'g', completed: 2 },
          { id: 'b', sets: 2, groupId: 'g', completed: 2 },
        ],
        [g],
      );
      expect(run(workout)).toHaveLength(4);
      workout.exercises[1]!.sets.push({
        id: 'b-s2',
        workoutExerciseId: 'b',
        setIndex: 2,
        source: 'added',
        completed: false,
      });
      const steps = run(workout);
      expect(trace(steps)).toEqual(['A1:0', 'A2:0', 'A1:1', 'A2:1', 'A2:2']);
      expect(steps.at(-1)).toMatchObject({ round: 3, rounds: 3, restAfter: { reason: 'round' } });
    });

    it('removing the last set of a member leaves it out of that round', () => {
      const workout = makeWorkout(
        [
          { id: 'a', sets: 3, groupId: 'g' },
          { id: 'b', sets: 3, groupId: 'g' },
        ],
        [g],
      );
      workout.exercises[1]!.sets.pop();
      const steps = run(workout);
      expect(trace(steps)).toEqual(['A1:0', 'A2:0', 'A1:1', 'A2:1', 'A1:2']);
      expect(steps.at(-1)?.restAfter).toEqual({ seconds: 180, reason: 'round' });
    });

    it('removing every set of a member shrinks the group to the others', () => {
      const workout = makeWorkout(
        [
          { id: 'a', sets: 2, groupId: 'g' },
          { id: 'b', sets: 2, groupId: 'g' },
        ],
        [g],
      );
      workout.exercises[0]!.sets = [];
      expect(trace(run(workout))).toEqual(['A2:0', 'A2:1']);
    });

    it('is a pure function: the input is not modified and equal inputs give equal outputs', () => {
      const workout = makeWorkout(
        [
          { id: 'a', sets: 2, groupId: 'g' },
          { id: 'b', sets: 2, groupId: 'g' },
        ],
        [g],
      );
      const before = JSON.stringify(workout);
      const first = run(workout);
      expect(JSON.stringify(workout)).toBe(before);
      expect(run(workout)).toEqual(first);
    });
  });
});

describe('groupLabels', () => {
  it('gives letters by order of the first member, numbers by position and the kind by size', () => {
    const exercises = [
      { id: 'a', order: 0, groupId: 'g2' },
      { id: 'b', order: 1, groupId: 'g2' },
      { id: 'solo', order: 2 },
      { id: 'c', order: 3, groupId: 'g1' },
      { id: 'd', order: 4, groupId: 'g1' },
      { id: 'e', order: 5, groupId: 'g1' },
    ];
    const labels = groupLabels(exercises, [{ id: 'g1' }, { id: 'g2' }]);
    expect(labels.map((l) => [l.groupId, l.letter, l.kind])).toEqual([
      ['g2', 'A', 'superset'],
      ['g1', 'B', 'circuit'],
    ]);
    expect(labels[0]).toMatchObject({
      memberIds: ['a', 'b'],
      memberLabels: { a: 'A1', b: 'A2' },
    });
    expect(labels[1]?.memberLabels).toEqual({ c: 'B1', d: 'B2', e: 'B3' });
  });

  it('works from the order field, not the array order, and skips unknown groups', () => {
    const labels = groupLabels(
      [
        { id: 'b', order: 1, groupId: 'g' },
        { id: 'a', order: 0, groupId: 'g' },
        { id: 'x', order: 2, groupId: 'unknown' },
      ],
      [{ id: 'g' }, { id: 'empty' }],
    );
    expect(labels).toHaveLength(1);
    expect(labels[0]?.memberIds).toEqual(['a', 'b']);
  });

  it('groupKind and groupLetter', () => {
    expect([2, 3, 6].map(groupKind)).toEqual(['superset', 'circuit', 'circuit']);
    expect([0, 1, 25, 26, 27, 51, 52].map(groupLetter)).toEqual([
      'A',
      'B',
      'Z',
      'AA',
      'AB',
      'AZ',
      'BA',
    ]);
  });
});
