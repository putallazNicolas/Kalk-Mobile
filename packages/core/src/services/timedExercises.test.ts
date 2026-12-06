import {
  DEFAULT_SET_DURATION_SECONDS,
  EXPORT_FORMAT,
  EXPORT_VERSION,
  NotFoundError,
  ValidationError,
  type ID,
  type MuscleGroup,
  type NewExerciseInput,
  type Repositories,
  type TrackingType,
} from '../contracts';
import { createInMemoryRepositories } from '../memory';
import { EXERCISE_SEED } from '../seed';
import { createSqliteRepositories } from '../sqlite';
import { createSqlJsDriver } from '../testing/sqlJsDriver';
import { createDomainServices } from './index';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const viaJson = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

type Build = (now: () => Date) => Promise<Repositories>;
const BACKENDS: [string, Build][] = [
  ['in-memory', async (now) => createInMemoryRepositories({ seed: false, now })],
  [
    'sqlite',
    async (now) => createSqliteRepositories(await createSqlJsDriver(), { seed: false, now }),
  ],
];

interface SetValues {
  weightKg?: number;
  reps?: number;
  durationSeconds?: number;
}

describe.each(BACKENDS)('timed exercises on %s', (_name, build) => {
  async function setup() {
    let current = new Date(2026, 10, 2, 10, 0);
    const now = () => current;
    const repos = await build(now);
    const services = createDomainServices(repos, { now });
    const exercise = async (
      name: string,
      extra: Partial<NewExerciseInput> = {},
      muscleGroup: MuscleGroup = 'core',
    ) => (await repos.exercises.create({ name, muscleGroup, ...extra })).id;
    const timed = (name: string, usesLoad = false) =>
      exercise(name, { trackingType: 'time', usesLoad });
    const advance = (ms: number) => {
      current = new Date(current.getTime() + ms);
    };
    /** A free workout with one exercise and the given completed sets; finishes it unless asked. */
    const session = async (exerciseId: ID, sets: SetValues[], finish = true) => {
      const w = await services.startFreeWorkout();
      await services.addExercisesToWorkout(w.id, [exerciseId]);
      let we = (await repos.workouts.getById(w.id))!.exercises[0]!;
      for (let i = we.sets.length; i < sets.length; i++) await repos.workouts.addSet(we.id);
      we = (await repos.workouts.getById(w.id))!.exercises[0]!;
      for (const [i, values] of sets.entries()) {
        await services.completeSet(we.sets[i]!.id, values);
      }
      advance(MIN);
      if (finish) {
        await services.finishWorkout(w.id);
        advance(DAY);
      }
      return w.id;
    };
    return { repos, services, exercise, timed, advance, session };
  }

  describe('Exercise', () => {
    it('defaults to "reps" and only keeps usesLoad for "time"', async () => {
      const { repos } = await setup();
      const plain = await repos.exercises.create({ name: 'A', muscleGroup: 'chest' });
      expect(plain.trackingType).toBe('reps');
      expect('usesLoad' in plain).toBe(false);
      const ignored = await repos.exercises.create({
        name: 'B',
        muscleGroup: 'chest',
        usesLoad: true,
      });
      expect('usesLoad' in ignored).toBe(false);
      const plank = await repos.exercises.create({
        name: 'C',
        muscleGroup: 'core',
        trackingType: 'time',
        usesLoad: true,
      });
      expect(plank).toMatchObject({ trackingType: 'time', usesLoad: true });
      expect(await repos.exercises.getById(plank.id)).toEqual(plank);
      await expect(
        repos.exercises.create({
          name: 'D',
          muscleGroup: 'core',
          trackingType: 'bogus' as TrackingType,
        }),
      ).rejects.toBeInstanceOf(ValidationError);
    });

    it('updates the tracking type of an exercise without history, not of one with history', async () => {
      const ctx = await setup();
      const id = await ctx.exercise('Libre');
      const timed = await ctx.repos.exercises.update(id, { trackingType: 'time', usesLoad: true });
      expect(timed).toMatchObject({ trackingType: 'time', usesLoad: true });
      const back = await ctx.repos.exercises.update(id, { trackingType: 'reps' });
      expect(back.trackingType).toBe('reps');
      expect('usesLoad' in back).toBe(false);

      await ctx.session(id, [{ weightKg: 10, reps: 8 }]);
      await expect(ctx.repos.exercises.update(id, { trackingType: 'time' })).rejects.toBeInstanceOf(
        ValidationError,
      );
      // other fields (and the same type) still go through
      expect(
        (await ctx.repos.exercises.update(id, { name: 'Otro', trackingType: 'reps' })).name,
      ).toBe('Otro');
    });
  });

  describe('planned sets', () => {
    async function dayWith(ctx: Awaited<ReturnType<typeof setup>>) {
      const routine = await ctx.repos.routines.create({ name: 'R' });
      return ctx.repos.routines.addDay(routine.id, { name: 'Día' });
    }

    it('needs a duration (5..600, step 5) and empty reps on a timed exercise', async () => {
      const ctx = await setup();
      const day = await dayWith(ctx);
      const plank = await ctx.timed('Plancha');
      const [ok] = await ctx.repos.routines.addPlannedExercises(day.id, [
        {
          exerciseId: plank,
          plannedSets: [
            { reps: '', durationSeconds: 45 },
            { reps: '', durationSeconds: 45 },
          ],
        },
      ]);
      expect(ok!.plannedSets).toEqual([
        { reps: '', durationSeconds: 45 },
        { reps: '', durationSeconds: 45 },
      ]);
      for (const bad of [
        [{ reps: '' }],
        [{ reps: '10', durationSeconds: 30 }],
        [{ reps: '', durationSeconds: 7 }],
        [{ reps: '', durationSeconds: 0 }],
        [{ reps: '', durationSeconds: 605 }],
        [{ reps: '', durationSeconds: 30.5 }],
      ]) {
        await expect(
          ctx.repos.routines.addPlannedExercises(day.id, [{ exerciseId: plank, plannedSets: bad }]),
        ).rejects.toBeInstanceOf(ValidationError);
      }
      // "same" needs equal durations
      await expect(
        ctx.repos.routines.updatePlannedExercise(ok!.id, {
          repsMode: 'same',
          plannedSets: [
            { reps: '', durationSeconds: 30 },
            { reps: '', durationSeconds: 45 },
          ],
        }),
      ).rejects.toBeInstanceOf(ValidationError);
      const perSet = await ctx.repos.routines.updatePlannedExercise(ok!.id, {
        repsMode: 'perSet',
        plannedSets: [
          { reps: '', durationSeconds: 30 },
          { reps: '', durationSeconds: 45 },
        ],
      });
      expect(perSet.plannedSets.map((s) => s.durationSeconds)).toEqual([30, 45]);
    });

    it('defaults to 3 × 0:30 for a timed exercise and refuses durations on reps exercises', async () => {
      const ctx = await setup();
      const day = await dayWith(ctx);
      const plank = await ctx.timed('Plancha');
      const curl = await ctx.exercise('Curl', {}, 'biceps');
      const [p, c] = await ctx.repos.routines.addPlannedExercises(day.id, [
        { exerciseId: plank },
        { exerciseId: curl },
      ]);
      expect(p!.plannedSets).toEqual(
        Array.from({ length: 3 }, () => ({
          reps: '',
          durationSeconds: DEFAULT_SET_DURATION_SECONDS,
        })),
      );
      expect(c!.plannedSets).toEqual(Array.from({ length: 3 }, () => ({ reps: '10' })));
      await expect(
        ctx.repos.routines.addPlannedExercises(day.id, [
          { exerciseId: curl, plannedSets: [{ reps: '10', durationSeconds: 30 }] },
        ]),
      ).rejects.toBeInstanceOf(ValidationError);
      // switching a planned exercise to a timed one needs a timed plan
      await expect(
        ctx.repos.routines.updatePlannedExercise(c!.id, { exerciseId: plank }),
      ).rejects.toBeInstanceOf(ValidationError);
      const switched = await ctx.repos.routines.updatePlannedExercise(c!.id, {
        exerciseId: plank,
        plannedSets: [{ reps: '', durationSeconds: 60 }],
      });
      expect(switched.exerciseId).toBe(plank);
    });

    it('snapshots the durations when the day starts', async () => {
      const ctx = await setup();
      const day = await dayWith(ctx);
      const plank = await ctx.timed('Plancha');
      const curl = await ctx.exercise('Curl', {}, 'biceps');
      await ctx.repos.routines.addPlannedExercises(day.id, [
        {
          exerciseId: plank,
          repsMode: 'perSet',
          plannedSets: [
            { reps: '', durationSeconds: 30 },
            { reps: '', durationSeconds: 45 },
          ],
        },
        { exerciseId: curl, plannedSets: [{ reps: '8' }] },
      ]);
      const w = await ctx.services.startWorkoutFromDay(day.id);
      const [wp, wc] = w.exercises;
      expect(wp).toMatchObject({
        plannedSets: 2,
        plannedReps: '0:30 · 0:45',
        plannedSetReps: ['', ''],
        plannedSetDurations: [30, 45],
      });
      expect(wp!.sets).toHaveLength(2);
      expect('plannedSetDurations' in wc!).toBe(false);
    });
  });

  describe('sets', () => {
    it('completes a timed set and validates the seconds (1..3600)', async () => {
      const ctx = await setup();
      const plank = await ctx.timed('Plancha');
      const w = await ctx.services.startFreeWorkout();
      const [we] = (await ctx.services.addExercisesToWorkout(w.id, [plank])).exercises;
      const setId = we!.sets[0]!.id;
      for (const bad of [0, 3601, 1.5, -3]) {
        await expect(
          ctx.services.completeSet(setId, { durationSeconds: bad }),
        ).rejects.toBeInstanceOf(ValidationError);
      }
      const done = await ctx.services.completeSet(setId, { durationSeconds: 3600 });
      expect(done).toMatchObject({ completed: true, durationSeconds: 3600 });
      expect('reps' in done).toBe(false);
      const again = await ctx.services.completeSet(setId, { durationSeconds: 45 });
      expect(again.durationSeconds).toBe(45);
      await expect(
        ctx.repos.workouts.addWorkoutExercises(w.id, [
          {
            exerciseId: plank,
            plannedSets: 1,
            plannedReps: '',
            plannedSetReps: [''],
            sets: [{ reps: 5, durationSeconds: 30 }],
          },
        ]),
      ).rejects.toBeInstanceOf(ValidationError);
    });

    it('includes the seconds in the previous performance', async () => {
      const ctx = await setup();
      const plank = await ctx.timed('Plancha', true);
      await ctx.session(plank, [
        { weightKg: 5, durationSeconds: 40 },
        { weightKg: 10, durationSeconds: 45 },
      ]);
      const prev = await ctx.services.getPreviousPerformance(plank);
      expect(prev!.sets).toEqual([
        { setIndex: 0, weightKg: 5, durationSeconds: 40 },
        { setIndex: 1, weightKg: 10, durationSeconds: 45 },
      ]);
    });
  });

  describe('addExercisesToWorkout (G1-1)', () => {
    it('starts a new exercise with one set: "10" reps or 0:30', async () => {
      const ctx = await setup();
      const curl = await ctx.exercise('Curl', {}, 'biceps');
      const plank = await ctx.timed('Plancha');
      const w = await ctx.services.startFreeWorkout();
      const detail = await ctx.services.addExercisesToWorkout(w.id, [curl, plank]);
      const [c, p] = detail.exercises;
      expect(c).toMatchObject({ plannedSets: 1, plannedSetReps: ['10'] });
      expect('plannedSetDurations' in c!).toBe(false);
      expect(p).toMatchObject({
        plannedSets: 1,
        plannedSetReps: [''],
        plannedSetDurations: [DEFAULT_SET_DURATION_SECONDS],
      });
      expect(c!.sets).toHaveLength(1);
      expect(p!.sets).toHaveLength(1);
      await expect(ctx.services.addExercisesToWorkout(w.id, ['nope'])).rejects.toBeInstanceOf(
        NotFoundError,
      );
    });

    it('copies the sets of the last time: weights, reps and durations as placeholders', async () => {
      const ctx = await setup();
      const curl = await ctx.exercise('Curl', {}, 'biceps');
      const plank = await ctx.timed('Plancha', true);
      await ctx.session(curl, [
        { weightKg: 20, reps: 12 },
        { weightKg: 20, reps: 10 },
        { weightKg: 22.5, reps: 8 },
        { weightKg: 22.5, reps: 8 },
      ]);
      await ctx.session(plank, [
        { weightKg: 5, durationSeconds: 40 },
        { weightKg: 5, durationSeconds: 45 },
      ]);
      const w = await ctx.services.startFreeWorkout();
      const [c, p] = (await ctx.services.addExercisesToWorkout(w.id, [curl, plank])).exercises;
      expect(c).toMatchObject({ plannedSets: 4, plannedSetReps: ['12', '10', '8', '8'] });
      expect(c!.sets.map((s) => [s.weightKg, s.reps, s.completed])).toEqual([
        [20, undefined, false],
        [20, undefined, false],
        [22.5, undefined, false],
        [22.5, undefined, false],
      ]);
      expect(p).toMatchObject({
        plannedSets: 2,
        plannedReps: '0:40 · 0:45',
        plannedSetReps: ['', ''],
        plannedSetDurations: [40, 45],
      });
      expect(p!.sets.map((s) => [s.weightKg, s.durationSeconds])).toEqual([
        [5, undefined],
        [5, undefined],
      ]);
    });
  });

  describe('personal records', () => {
    it('without load: the longest time beats the previous maximum', async () => {
      const ctx = await setup();
      const plank = await ctx.timed('Plancha');
      const first = await ctx.session(plank, [{ durationSeconds: 40 }]);
      expect((await ctx.services.getWorkoutSummary(first)).personalRecords).toEqual([]);
      const second = await ctx.session(plank, [{ durationSeconds: 30 }, { durationSeconds: 45 }]);
      const records = (await ctx.services.getWorkoutSummary(second)).personalRecords;
      expect(records).toEqual([
        {
          exerciseId: plank,
          exerciseName: 'Plancha',
          type: 'time',
          valueKg: 0,
          durationSeconds: 45,
          previousTime: { durationSeconds: 40 },
        },
      ]);
      const third = await ctx.session(plank, [{ durationSeconds: 45 }]);
      expect((await ctx.services.getWorkoutSummary(third)).personalRecords).toEqual([]);
    });

    it('with load: 10 kg · 0:45 beats 10 kg · 0:40 and 5 kg · 0:45', async () => {
      const ctx = await setup();
      const walk = await ctx.timed('Caminata', true);
      await ctx.session(walk, [{ weightKg: 10, durationSeconds: 40 }]);
      await ctx.session(walk, [{ weightKg: 5, durationSeconds: 45 }]);
      const w = await ctx.session(walk, [{ weightKg: 10, durationSeconds: 45 }]);
      const [record] = (await ctx.services.getWorkoutSummary(w)).personalRecords;
      expect(record).toMatchObject({
        type: 'time',
        valueKg: 10,
        durationSeconds: 45,
        // the longest earlier set
        previousTime: { weightKg: 5, durationSeconds: 45 },
      });
    });

    it('with load: 10 kg · 0:45 is a record against 12 kg · 0:40 (neither beats the other)', async () => {
      const ctx = await setup();
      const walk = await ctx.timed('Caminata', true);
      await ctx.session(walk, [{ weightKg: 12, durationSeconds: 40 }]);
      const w = await ctx.session(walk, [{ weightKg: 10, durationSeconds: 45 }]);
      const [record] = (await ctx.services.getWorkoutSummary(w)).personalRecords;
      expect(record).toMatchObject({
        valueKg: 10,
        durationSeconds: 45,
        previousTime: { weightKg: 12, durationSeconds: 40 },
      });
    });

    it('with load: equal or dominated sets are not records', async () => {
      const ctx = await setup();
      const walk = await ctx.timed('Caminata', true);
      await ctx.session(walk, [{ weightKg: 10, durationSeconds: 45 }]);
      for (const set of [
        { weightKg: 10, durationSeconds: 45 },
        { weightKg: 8, durationSeconds: 45 },
        { weightKg: 10, durationSeconds: 30 },
      ]) {
        const w = await ctx.session(walk, [set]);
        expect((await ctx.services.getWorkoutSummary(w)).personalRecords).toEqual([]);
      }
    });

    it('a timed exercise never produces weight / e1RM records, and a first time none at all', async () => {
      const ctx = await setup();
      const walk = await ctx.timed('Caminata', true);
      const w1 = await ctx.session(walk, [{ weightKg: 10, durationSeconds: 40 }]);
      expect((await ctx.services.getWorkoutSummary(w1)).personalRecords).toEqual([]);
      const w2 = await ctx.session(walk, [{ weightKg: 20, durationSeconds: 40 }]);
      const records = (await ctx.services.getWorkoutSummary(w2)).personalRecords;
      expect(records.map((r) => r.type)).toEqual(['time']);
    });
  });

  describe('summary, progress, deletion impact and weekly volume', () => {
    it('adds seconds without touching the volume', async () => {
      const ctx = await setup();
      const press = await ctx.exercise('Press', {}, 'chest');
      const walk = await ctx.timed('Caminata', true);
      const w = await ctx.services.startFreeWorkout();
      await ctx.services.addExercisesToWorkout(w.id, [press, walk]);
      let detail = (await ctx.repos.workouts.getById(w.id))!;
      await ctx.repos.workouts.addSet(detail.exercises[1]!.id);
      detail = (await ctx.repos.workouts.getById(w.id))!;
      await ctx.services.completeSet(detail.exercises[0]!.sets[0]!.id, { weightKg: 50, reps: 10 });
      await ctx.services.completeSet(detail.exercises[1]!.sets[0]!.id, {
        weightKg: 20,
        durationSeconds: 30,
      });
      await ctx.services.completeSet(detail.exercises[1]!.sets[1]!.id, {
        weightKg: 15,
        durationSeconds: 50,
      });
      ctx.advance(MIN);
      await ctx.services.finishWorkout(w.id);

      const summary = await ctx.services.getWorkoutSummary(w.id);
      expect(summary).toMatchObject({
        volumeKg: 500,
        timedSecondsTotal: 80,
        completedSets: 3,
        exerciseCount: 2,
      });
      const [sp, sw] = summary.exercises;
      expect(sp).toMatchObject({ volumeKg: 500, durationSecondsTotal: 0 });
      expect('bestTimeSet' in sp!).toBe(false);
      expect(sw).toMatchObject({
        volumeKg: 0,
        durationSecondsTotal: 80,
        bestTimeSet: { durationSeconds: 50, weightKg: 15 },
      });
      expect('bestSet' in sw!).toBe(false);

      const progress = await ctx.services.getExerciseProgress(walk);
      expect(progress).toHaveLength(1);
      expect(progress[0]).toMatchObject({
        bestWeightKg: 0,
        bestE1rmKg: 0,
        volumeKg: 0,
        bestTimeSet: { durationSeconds: 50, weightKg: 15 },
      });
      expect((await ctx.services.getRecentWorkouts(1))[0]!.volumeKg).toBe(500);
      const weekly = await ctx.services.getWeeklyStats(1);
      expect(weekly[0]).toMatchObject({ workouts: 1, volumeKg: 500 });
    });

    it('reports the previous time when deleting the workout that set the record', async () => {
      const ctx = await setup();
      const plank = await ctx.timed('Plancha');
      await ctx.session(plank, [{ durationSeconds: 40 }]);
      const record = await ctx.session(plank, [{ durationSeconds: 55 }]);
      await ctx.repos.workouts.softDelete(record);
      await ctx.repos.workouts.restore(record);
      const impact = await ctx.services.getDeletionImpact(record);
      expect(impact).toEqual([
        { exerciseId: plank, exerciseName: 'Plancha', previousTime: { durationSeconds: 40 } },
      ]);
    });
  });

  describe('getRecentExercises', () => {
    it('orders by the last workout, newest first, with the limit and the last sets', async () => {
      const ctx = await setup();
      const a = await ctx.exercise('A', {}, 'chest');
      const b = await ctx.timed('B');
      const c = await ctx.exercise('C', {}, 'back');
      const d = await ctx.exercise('D', {}, 'back');
      await ctx.exercise('Nunca', {}, 'back');
      await ctx.session(a, [{ weightKg: 10, reps: 5 }]);
      await ctx.session(b, [{ durationSeconds: 45 }, { durationSeconds: 50 }]);
      await ctx.session(c, [{ weightKg: 30, reps: 8 }]);
      await ctx.session(a, [{ weightKg: 12, reps: 6 }]);
      await ctx.session(d, [{ weightKg: 1, reps: 1 }]);
      await ctx.repos.exercises.archive(d);

      const recents = await ctx.services.getRecentExercises(8);
      expect(recents.map((r) => r.exercise.name)).toEqual(['A', 'C', 'B']);
      expect(recents[0]!.lastSets).toEqual([{ setIndex: 0, weightKg: 12, reps: 6 }]);
      expect(recents[2]!.lastSets).toEqual([
        { setIndex: 0, durationSeconds: 45 },
        { setIndex: 1, durationSeconds: 50 },
      ]);
      expect((await ctx.services.getRecentExercises(2)).map((r) => r.exercise.name)).toEqual([
        'A',
        'C',
      ]);
      expect(await ctx.services.getRecentExercises(0)).toEqual([]);
    });

    it('includes the workout in progress and skips deleted workouts', async () => {
      const ctx = await setup();
      const a = await ctx.exercise('A', {}, 'chest');
      const b = await ctx.exercise('B', {}, 'chest');
      const gone = await ctx.session(a, [{ weightKg: 10, reps: 5 }]);
      await ctx.repos.workouts.softDelete(gone);
      await ctx.session(b, [{ weightKg: 10, reps: 5 }], false);
      const recents = await ctx.services.getRecentExercises(8);
      expect(recents.map((r) => r.exercise.name)).toEqual(['B']);
    });
  });

  describe('free workouts: repeat', () => {
    it('lists the last finished free workouts with exercises and set counts', async () => {
      const ctx = await setup();
      const a = await ctx.exercise('A', {}, 'chest');
      const b = await ctx.timed('B');
      const ids: string[] = [];
      for (let i = 0; i < 3; i++) {
        const w = await ctx.services.startFreeWorkout();
        await ctx.services.addExercisesToWorkout(w.id, [a, b]);
        const detail = (await ctx.repos.workouts.getById(w.id))!;
        for (let n = 0; n < i; n++) await ctx.repos.workouts.addSet(detail.exercises[0]!.id);
        await ctx.services.completeSet(detail.exercises[0]!.sets[0]!.id, { reps: 5 });
        ctx.advance(MIN);
        await ctx.services.finishWorkout(w.id);
        ids.push(w.id);
        ctx.advance(DAY);
      }
      // an empty free workout and a routine workout do not count
      const empty = await ctx.services.startFreeWorkout();
      await ctx.services.finishWorkout(empty.id);
      ctx.advance(DAY);
      const routine = await ctx.repos.routines.create({ name: 'R' });
      const day = await ctx.repos.routines.addDay(routine.id, { name: 'Día' });
      await ctx.repos.routines.addPlannedExercises(day.id, [{ exerciseId: a }]);
      const rw = await ctx.services.startWorkoutFromDay(day.id);
      await ctx.services.finishWorkout(rw.id);

      const list = await ctx.services.getRepeatableFreeWorkouts(2);
      expect(list.map((r) => r.workout.id)).toEqual([ids[2], ids[1]]);
      expect(list[0]!.exercises).toEqual([
        { exerciseId: a, exerciseName: 'A', sets: 3 },
        { exerciseId: b, exerciseName: 'B', sets: 1 },
      ]);
      expect(await ctx.services.getRepeatableFreeWorkouts(0)).toEqual([]);
    });

    it('repeats a free workout into an empty one, with the same number of sets', async () => {
      const ctx = await setup();
      const a = await ctx.exercise('A', {}, 'chest');
      const b = await ctx.timed('B', true);
      const source = await ctx.services.startFreeWorkout();
      await ctx.services.addExercisesToWorkout(source.id, [a, b]);
      const detail = (await ctx.repos.workouts.getById(source.id))!;
      await ctx.repos.workouts.addSet(detail.exercises[0]!.id);
      await ctx.repos.workouts.addSet(detail.exercises[0]!.id);
      const full = (await ctx.repos.workouts.getById(source.id))!;
      for (const [i, s] of full.exercises[0]!.sets.entries()) {
        await ctx.services.completeSet(s.id, { weightKg: 20 + i, reps: 10 });
      }
      await ctx.services.completeSet(full.exercises[1]!.sets[0]!.id, {
        weightKg: 5,
        durationSeconds: 45,
      });
      ctx.advance(MIN);
      await ctx.services.finishWorkout(source.id);
      ctx.advance(DAY);

      const target = await ctx.services.startFreeWorkout();
      const repeated = await ctx.services.repeatFreeWorkout(target.id, source.id);
      expect(repeated.exercises.map((e) => [e.exerciseId, e.sets.length, e.origin])).toEqual([
        [a, 3, 'added'],
        [b, 1, 'added'],
      ]);
      expect(repeated.exercises[0]!.sets.map((s) => s.weightKg)).toEqual([20, 21, 22]);
      expect(repeated.exercises[1]).toMatchObject({ plannedSetDurations: [45] });
      await expect(ctx.services.repeatFreeWorkout(target.id, source.id)).rejects.toBeInstanceOf(
        ValidationError,
      );
      await expect(ctx.services.repeatFreeWorkout('nope', source.id)).rejects.toBeInstanceOf(
        NotFoundError,
      );
    });
  });

  describe('changeTrackingType', () => {
    it('converts sets, planned sets and the workout in progress, and back', async () => {
      const ctx = await setup();
      const press = await ctx.exercise('Press', { usesLoad: true }, 'chest');
      const routine = await ctx.repos.routines.create({ name: 'R' });
      const day = await ctx.repos.routines.addDay(routine.id, { name: 'Día' });
      const [planned] = await ctx.repos.routines.addPlannedExercises(day.id, [
        {
          exerciseId: press,
          repsMode: 'perSet',
          plannedSets: [{ reps: '12' }, { reps: '8-10' }, { reps: '4003' }],
        },
      ]);
      const first = await ctx.session(press, [
        { weightKg: 20, reps: 12 },
        { weightKg: 20, reps: 4000 },
      ]);
      const inProgress = await ctx.services.startWorkoutFromDay(day.id);
      await ctx.services.completeSet(inProgress.exercises[0]!.sets[0]!.id, { reps: 13 });
      expect(await ctx.services.countCompletedSets(press)).toBe(3);

      const changed = await ctx.services.changeTrackingType(press, {
        trackingType: 'time',
        usesLoad: true,
      });
      expect(changed).toMatchObject({ trackingType: 'time', usesLoad: true });
      expect(await ctx.repos.exercises.getById(press)).toEqual(changed);

      const old = (await ctx.repos.workouts.getById(first))!.exercises[0]!;
      expect(old).toMatchObject({ plannedSetReps: [''], plannedSetDurations: [10] });
      expect(old.sets.map((s) => [s.weightKg, s.reps, s.durationSeconds])).toEqual([
        [20, undefined, 12],
        [20, undefined, 3600], // clamped
      ]);
      const live = (await ctx.repos.workouts.getById(inProgress.id))!.exercises[0]!;
      expect(live.plannedSetDurations).toEqual([10, 30, 600]);
      expect(live.sets[0]).toMatchObject({ durationSeconds: 13, completed: true });
      expect('reps' in live.sets[0]!).toBe(false);
      const [plannedAfter] = (await ctx.repos.routines.getDay(day.id))!.exercises;
      expect(plannedAfter!.id).toBe(planned!.id);
      expect(plannedAfter!.plannedSets).toEqual([
        { reps: '', durationSeconds: 10 },
        { reps: '', durationSeconds: 30 },
        { reps: '', durationSeconds: 600 },
      ]);
      expect(await ctx.services.countCompletedSets(press)).toBe(3);
      // the workout in progress is still in progress, the rest of the data is intact
      expect((await ctx.repos.workouts.getInProgress())?.id).toBe(inProgress.id);

      // changing only usesLoad never converts
      const noLoad = await ctx.services.changeTrackingType(press, {
        trackingType: 'time',
        usesLoad: false,
      });
      expect('usesLoad' in noLoad).toBe(false);
      expect(
        (await ctx.repos.workouts.getById(first))!.exercises[0]!.sets.map((s) => s.durationSeconds),
      ).toEqual([12, 3600]);

      const back = await ctx.services.changeTrackingType(press, { trackingType: 'reps' });
      expect(back).toMatchObject({ trackingType: 'reps' });
      const restored = (await ctx.repos.workouts.getById(first))!.exercises[0]!;
      expect(restored.plannedSetReps).toEqual(['10']);
      expect(restored.sets.map((s) => [s.reps, s.durationSeconds])).toEqual([
        [12, undefined],
        [3600, undefined],
      ]);
      const [plannedBack] = (await ctx.repos.routines.getDay(day.id))!.exercises;
      expect(plannedBack!.plannedSets).toEqual([{ reps: '10' }, { reps: '30' }, { reps: '600' }]);
      await expect(
        ctx.services.changeTrackingType('nope', { trackingType: 'time' }),
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it('works on a catalog exercise (the repository cannot edit those)', async () => {
      const repos = await (_name === 'sqlite'
        ? createSqliteRepositories(await createSqlJsDriver())
        : createInMemoryRepositories());
      const services = createDomainServices(repos);
      const changed = await services.changeTrackingType('seed-squat', { trackingType: 'time' });
      expect(changed).toMatchObject({ id: 'seed-squat', trackingType: 'time', isCustom: false });
      expect((await repos.exercises.getById('seed-squat'))!.trackingType).toBe('time');
      await services.changeTrackingType('seed-plank', { trackingType: 'reps' });
      expect((await repos.exercises.getById('seed-plank'))!.trackingType).toBe('reps');
      // the rest of the catalog is untouched
      expect(await repos.exercises.getById('seed-farmer-walk')).toMatchObject({
        trackingType: 'time',
        usesLoad: true,
      });
    });
  });

  describe('plan changes with timed exercises', () => {
    it('writes an added timed exercise back to the day with its duration', async () => {
      const ctx = await setup();
      const press = await ctx.exercise('Press', {}, 'chest');
      const plank = await ctx.timed('Plancha');
      const routine = await ctx.repos.routines.create({ name: 'R' });
      const day = await ctx.repos.routines.addDay(routine.id, { name: 'Día' });
      await ctx.repos.routines.addPlannedExercises(day.id, [{ exerciseId: press }]);
      const w = await ctx.services.startWorkoutFromDay(day.id);
      const added = await ctx.services.addExercisesToWorkout(w.id, [plank]);
      const we = added.exercises[1]!;
      await ctx.repos.workouts.addSet(we.id);
      const sets = (await ctx.repos.workouts.getById(w.id))!.exercises[1]!.sets;
      await ctx.services.completeSet(sets[0]!.id, { durationSeconds: 45 });
      await ctx.services.completeSet(sets[1]!.id, { durationSeconds: 47 });
      ctx.advance(MIN);
      await ctx.services.finishWorkout(w.id);

      const changes = await ctx.services.getPlanChanges(w.id);
      expect(changes.items).toContainEqual({
        kind: 'added',
        exerciseId: plank,
        exerciseName: 'Plancha',
        sets: 2,
        reps: '0:45',
      });
      await ctx.services.applyPlanChanges(w.id);
      const [, p] = (await ctx.repos.routines.getDay(day.id))!.exercises;
      expect(p!.plannedSets).toEqual([
        { reps: '', durationSeconds: 45 },
        { reps: '', durationSeconds: 45 },
      ]);
    });
  });

  describe('export / import', () => {
    it('round-trips durations, tracking types and plans through JSON', async () => {
      const ctx = await setup();
      const walk = await ctx.timed('Caminata', true);
      const routine = await ctx.repos.routines.create({ name: 'R' });
      const day = await ctx.repos.routines.addDay(routine.id, { name: 'Día' });
      await ctx.repos.routines.addPlannedExercises(day.id, [
        { exerciseId: walk, plannedSets: [{ reps: '', durationSeconds: 60 }] },
      ]);
      await ctx.session(walk, [{ weightKg: 10, durationSeconds: 45 }]);
      const file = viaJson(await ctx.services.exportAllData());
      expect(file.version).toBe(EXPORT_VERSION);
      expect(file.version).toBe(8);

      const target = await build(() => new Date(2026, 10, 3));
      const result = await createDomainServices(target).importAllData(file);
      expect(result.skipped).toBeUndefined();
      // the source has no catalog, so the import adds it: compare without those rows
      const imported = viaJson(await target.backup.snapshot());
      imported.exercises = imported.exercises.filter((e) => e.isCustom);
      expect(imported).toEqual(file.data);
    });

    it('imports a v3 file as "reps" with no durations', async () => {
      const ctx = await setup();
      const ts = '2026-05-01T10:00:00.000Z';
      const owner = { ownerId: 'local-user', createdBy: 'local-user' };
      const v3 = {
        format: EXPORT_FORMAT,
        version: 3,
        exportedAt: ts,
        data: {
          exercises: [
            {
              id: 'e1',
              name: 'Plancha propia',
              muscleGroup: 'core',
              isCustom: true,
              createdAt: ts,
              updatedAt: ts,
              ...owner,
            },
          ],
          routines: [],
          routineDays: [],
          plannedExercises: [],
          workouts: [
            {
              id: 'w1',
              kind: 'free',
              name: 'Libre',
              startedAt: ts,
              finishedAt: ts,
              ...owner,
            },
          ],
          workoutExercises: [
            {
              id: 'we1',
              workoutId: 'w1',
              exerciseId: 'e1',
              order: 0,
              origin: 'added',
              plannedSets: 1,
              plannedReps: '10',
              plannedSetReps: ['10'],
              skipped: false,
            },
          ],
          workoutSets: [
            {
              id: 's1',
              workoutExerciseId: 'we1',
              setIndex: 0,
              source: 'planned',
              weightKg: 0,
              reps: 60,
              completed: true,
              completedAt: ts,
            },
          ],
          settings: { unit: 'kg', restTimerEnabled: true, restNotifications: 'unasked' },
        },
      };
      const result = await ctx.services.importAllData(v3);
      // the file's exercise plus the whole catalog, which the file did not have
      expect(result).toEqual({ exercises: 1 + EXERCISE_SEED.length, routines: 0, workouts: 1 });
      expect(await ctx.repos.exercises.getById('e1')).toMatchObject({ trackingType: 'reps' });
      const w = (await ctx.repos.workouts.getById('w1'))!;
      expect(w.exercises[0]!.sets[0]).toMatchObject({ reps: 60 });
      expect('plannedSetDurations' in w.exercises[0]!).toBe(false);
      expect(await ctx.repos.exercises.getById('seed-plank')).toMatchObject({
        trackingType: 'time',
      });
    });

    it('skips invalid sets and reports them instead of aborting', async () => {
      const ctx = await setup();
      const plank = await ctx.timed('Plancha');
      const curl = await ctx.exercise('Curl', {}, 'biceps');
      await ctx.session(plank, [{ durationSeconds: 40 }, { durationSeconds: 45 }]);
      await ctx.session(curl, [{ weightKg: 10, reps: 5 }]);
      const file = viaJson(await ctx.services.exportAllData());
      const sets = file.data.workoutSets;
      const plankSets = sets.filter((s) => s.durationSeconds !== undefined);
      expect(plankSets).toHaveLength(2);
      const [p0, p1] = plankSets;
      const curlSet = sets.find((s) => s.reps !== undefined)!;
      // a timed set with reps, a reps set with seconds, seconds out of range, a completed timed set without
      sets.push(
        { ...p0!, id: 'bad1', setIndex: 2, reps: 5 },
        { ...curlSet, id: 'bad2', setIndex: 1, reps: undefined, durationSeconds: 30 },
        { ...p1!, id: 'bad3', setIndex: 3, durationSeconds: 7200 },
        { ...p1!, id: 'bad4', setIndex: 4, durationSeconds: undefined },
        { ...p1!, id: 'bad5', setIndex: 5, durationSeconds: 0 },
      );
      // an invalid set in the middle: the ones after it close the gap
      p0!.setIndex = 0;
      const target = await build(() => new Date(2026, 10, 3));
      const result = await createDomainServices(target).importAllData(viaJson(file));
      expect(result.skipped).toHaveLength(5);
      expect(result.skipped!.every((m) => m.startsWith('workoutSets['))).toBe(true);
      const snapshot = await target.backup.snapshot();
      expect(snapshot.workoutSets.map((s) => s.id).sort()).toEqual(
        [...sets.filter((s) => !s.id.startsWith('bad')).map((s) => s.id)].sort(),
      );
      expect(result.workouts).toBe(2);
    });

    it('fills the setIndex gaps left by a skipped set', async () => {
      const ctx = await setup();
      const plank = await ctx.timed('Plancha');
      await ctx.session(plank, [
        { durationSeconds: 40 },
        { durationSeconds: 45 },
        { durationSeconds: 50 },
      ]);
      const file = viaJson(await ctx.services.exportAllData());
      const middle = file.data.workoutSets.find((s) => s.setIndex === 1)!;
      middle.durationSeconds = 99999;
      const target = await build(() => new Date(2026, 10, 3));
      const result = await createDomainServices(target).importAllData(file);
      expect(result.skipped).toHaveLength(1);
      const kept = (await target.backup.snapshot()).workoutSets;
      expect(kept.map((s) => [s.setIndex, s.durationSeconds]).sort()).toEqual([
        [0, 40],
        [1, 50],
      ]);
    });
  });
});
