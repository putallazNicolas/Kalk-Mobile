import {
  NotFoundError,
  ValidationError,
  type ID,
  type MovementPattern,
  type Repositories,
} from '../contracts';
import { createInMemoryRepositories } from '../memory';
import { createSqliteRepositories } from '../sqlite';
import { createSqlJsDriver } from '../testing/sqlJsDriver';
import { createDomainServices } from './index';

type Build = (now: () => Date) => Promise<Repositories>;
const BACKENDS: [string, Build][] = [
  ['in-memory', async (now) => createInMemoryRepositories({ seed: false, now })],
  [
    'sqlite',
    async (now) => createSqliteRepositories(await createSqlJsDriver(), { seed: false, now }),
  ],
];

const STRAPS = 'seed-accessory-straps';
const BELT = 'seed-accessory-belt';
const WRAPS = 'seed-accessory-wrist_wraps';
const CHALK = 'seed-accessory-chalk';

interface PastSet {
  kg?: number;
  reps?: number;
  sec?: number;
  acc?: ID[];
  done?: boolean;
}

describe.each(BACKENDS)('accessories services on %s', (_name, build) => {
  async function setup() {
    let tick = 0;
    const base = new Date(2026, 11, 1, 8, 0).getTime();
    const now = () => new Date(base + 3_600_000 * tick++);
    const repos = await build(now);
    const services = createDomainServices(repos, { now });
    const exercise = async (name: string, movementPattern: MovementPattern = 'isolation') =>
      (await repos.exercises.create({ name, muscleGroup: 'back', movementPattern })).id;
    const show = (...ids: ID[]) =>
      Promise.all(ids.map((id) => repos.accessories.update(id, { isVisible: true })));
    const enable = () => repos.settings.update({ accessoriesEnabled: true });
    /** A finished workout with one exercise and the given sets (all done unless `done: false`). */
    const past = async (exerciseId: ID, sets: PastSet[], tracked = true) => {
      const w = await repos.workouts.create({
        kind: 'free',
        name: 'Libre',
        startedAt: now().toISOString(),
        ...(tracked ? { accessoriesTracked: true } : {}),
        exercises: [
          {
            exerciseId,
            plannedSets: sets.length,
            plannedReps: '',
            plannedSetReps: sets.map(() => '10'),
            sets: sets.map((s) => ({
              ...(s.kg !== undefined ? { weightKg: s.kg } : {}),
              ...(s.reps !== undefined ? { reps: s.reps } : {}),
              ...(s.sec !== undefined ? { durationSeconds: s.sec } : {}),
              ...(s.acc ? { accessoryIds: s.acc } : {}),
            })),
          },
        ],
      });
      const created = w.exercises[0]!.sets;
      for (const [i, s] of sets.entries()) {
        if (s.done === false) continue;
        await repos.workouts.updateSet(created[i]!.id, {
          completed: true,
          completedAt: now().toISOString(),
        });
      }
      await services.finishWorkout(w.id);
      return w.id;
    };
    /** A routine day with the exercises (3 sets of 10 each), ready to start. */
    const dayOf = async (...exerciseIds: ID[]) => {
      const routine = await repos.routines.create({ name: 'Rutina' });
      const day = await repos.routines.addDay(routine.id, { name: 'Día A' });
      await repos.routines.addPlannedExercises(
        day.id,
        exerciseIds.map((exerciseId) => ({
          exerciseId,
          plannedSets: [{ reps: '10' }, { reps: '10' }, { reps: '10' }],
        })),
      );
      return day;
    };
    return { repos, services, exercise, show, enable, past, dayOf, now };
  }
  type Ctx = Awaited<ReturnType<typeof setup>>;

  const accOf = (sets: { accessoryIds?: ID[] }[]) => sets.map((s) => s.accessoryIds ?? []);
  const setsOf = async (ctx: Ctx, workoutId: ID, exerciseId: ID) =>
    (await ctx.repos.workouts.getById(workoutId))!.exercises.find(
      (e) => e.exerciseId === exerciseId,
    )!.sets;

  describe('getExerciseAccessories', () => {
    it('shows the visible accessories whose defaultPatterns include the movement, by order', async () => {
      const ctx = await setup();
      const pull = await ctx.exercise('Remo', 'pull');
      const squat = await ctx.exercise('Sentadilla', 'squat');
      const curl = await ctx.exercise('Curl', 'isolation');
      // Nothing is visible until the user ticks it in Perfil.
      expect(await ctx.services.getExerciseAccessories(pull)).toEqual([]);
      await ctx.show(CHALK, STRAPS, BELT, WRAPS);
      expect((await ctx.services.getExerciseAccessories(pull)).map((a) => a.id)).toEqual([
        STRAPS,
        CHALK,
      ]);
      expect((await ctx.services.getExerciseAccessories(squat)).map((a) => a.id)).toEqual([BELT]);
      expect(await ctx.services.getExerciseAccessories(curl)).toEqual([]);
      // Independent of Settings.accessoriesEnabled (which is off here).
      expect((await ctx.repos.settings.get()).accessoriesEnabled).toBe(false);
    });

    it('a hidden or deleted accessory never shows, chosen or by default', async () => {
      const ctx = await setup();
      const pull = await ctx.exercise('Remo', 'pull');
      await ctx.show(STRAPS);
      const mine = await ctx.repos.accessories.create({ name: 'Mi cosa' });
      await ctx.repos.accessories.setExerciseAccessories(pull, [mine.id, CHALK, STRAPS]);
      // CHALK is hidden: out.
      expect((await ctx.services.getExerciseAccessories(pull)).map((a) => a.id)).toEqual([
        STRAPS,
        mine.id,
      ]);
      await ctx.repos.accessories.delete(mine.id);
      expect((await ctx.services.getExerciseAccessories(pull)).map((a) => a.id)).toEqual([STRAPS]);
    });

    it('chosen accessories replace the defaults ("ninguno" included) until reset', async () => {
      const ctx = await setup();
      const pull = await ctx.exercise('Remo', 'pull');
      await ctx.show(STRAPS, CHALK, BELT);
      await ctx.repos.accessories.setExerciseAccessories(pull, [BELT]);
      expect((await ctx.services.getExerciseAccessories(pull)).map((a) => a.id)).toEqual([BELT]);
      await ctx.repos.accessories.setExerciseAccessories(pull, []);
      expect(await ctx.services.getExerciseAccessories(pull)).toEqual([]);
      await ctx.repos.accessories.resetExerciseAccessories(pull);
      expect((await ctx.services.getExerciseAccessories(pull)).map((a) => a.id)).toEqual([
        STRAPS,
        CHALK,
      ]);
      await expect(ctx.services.getExerciseAccessories('nope')).rejects.toBeInstanceOf(
        NotFoundError,
      );
    });
  });

  describe('startTrackingAccessories (AC-1a "como la última vez")', () => {
    async function inProgress(ctx: Ctx, exerciseId: ID, sets = 3) {
      const w = await ctx.repos.workouts.create({
        kind: 'free',
        name: 'Libre',
        startedAt: ctx.now().toISOString(),
        exercises: [
          {
            exerciseId,
            plannedSets: sets,
            plannedReps: '',
            plannedSetReps: Array.from({ length: sets }, () => '10'),
            sets: Array.from({ length: sets }, () => ({ weightKg: 50 })),
          },
        ],
      });
      return w.id;
    }

    it('an exercise never done starts with all its accessories on, and marks the workout', async () => {
      const ctx = await setup();
      const pull = await ctx.exercise('Remo', 'pull');
      await ctx.show(STRAPS, CHALK);
      const id = await inProgress(ctx, pull);
      const result = await ctx.services.startTrackingAccessories(id);
      expect(result.accessoriesTracked).toBe(true);
      expect(accOf(result.exercises[0]!.sets)).toEqual([
        [STRAPS, CHALK],
        [STRAPS, CHALK],
        [STRAPS, CHALK],
      ]);
      expect((await ctx.repos.workouts.getById(id))?.accessoriesTracked).toBe(true);
    });

    it('with no accessories to show it only marks the workout', async () => {
      const ctx = await setup();
      const curl = await ctx.exercise('Curl');
      const id = await inProgress(ctx, curl);
      const result = await ctx.services.startTrackingAccessories(id);
      expect(result.accessoriesTracked).toBe(true);
      expect(accOf(result.exercises[0]!.sets)).toEqual([[], [], []]);
    });

    it('set N takes the accessories of set N of the last time; extra sets repeat the last one', async () => {
      const ctx = await setup();
      const pull = await ctx.exercise('Remo', 'pull');
      await ctx.show(STRAPS, CHALK);
      await ctx.past(pull, [
        { kg: 50, reps: 10, acc: [STRAPS, CHALK] },
        { kg: 50, reps: 10, acc: [STRAPS] },
      ]);
      const id = await inProgress(ctx, pull, 4);
      const result = await ctx.services.startTrackingAccessories(id);
      expect(accOf(result.exercises[0]!.sets)).toEqual([
        [STRAPS, CHALK],
        [STRAPS],
        [STRAPS],
        [STRAPS],
      ]);
    });

    it('last time with nothing on means nothing on (it is not "never done")', async () => {
      const ctx = await setup();
      const pull = await ctx.exercise('Remo', 'pull');
      await ctx.show(STRAPS);
      await ctx.past(pull, [{ kg: 50, reps: 10 }]);
      const id = await inProgress(ctx, pull);
      const result = await ctx.services.startTrackingAccessories(id);
      expect(accOf(result.exercises[0]!.sets)).toEqual([[], [], []]);
    });

    it('keeps only the accessories the exercise still shows', async () => {
      const ctx = await setup();
      const pull = await ctx.exercise('Remo', 'pull');
      await ctx.show(STRAPS, CHALK);
      await ctx.past(pull, [{ kg: 50, reps: 10, acc: [STRAPS, CHALK] }]);
      await ctx.repos.accessories.update(CHALK, { isVisible: false });
      const id = await inProgress(ctx, pull, 2);
      const result = await ctx.services.startTrackingAccessories(id);
      expect(accOf(result.exercises[0]!.sets)).toEqual([[STRAPS], [STRAPS]]);
    });

    it('an older session without the flag says nothing about accessories', async () => {
      const ctx = await setup();
      const pull = await ctx.exercise('Remo', 'pull');
      await ctx.show(STRAPS);
      await ctx.past(pull, [{ kg: 50, reps: 10 }], false); // before accessories existed
      const id = await inProgress(ctx, pull, 2);
      expect(accOf((await ctx.services.startTrackingAccessories(id)).exercises[0]!.sets)).toEqual([
        [STRAPS],
        [STRAPS],
      ]);
    });

    it('the last TRACKED session counts, even if an untracked one is more recent', async () => {
      const ctx = await setup();
      const pull = await ctx.exercise('Remo', 'pull');
      await ctx.show(STRAPS, CHALK);
      await ctx.past(pull, [{ kg: 50, reps: 10, acc: [CHALK] }]);
      await ctx.past(pull, [{ kg: 50, reps: 10 }], false);
      const id = await inProgress(ctx, pull, 1);
      expect(accOf((await ctx.services.startTrackingAccessories(id)).exercises[0]!.sets)).toEqual([
        [CHALK],
      ]);
    });

    it('never touches completed sets nor sets that already have accessories; is idempotent', async () => {
      const ctx = await setup();
      const pull = await ctx.exercise('Remo', 'pull');
      await ctx.show(STRAPS, CHALK);
      const id = await inProgress(ctx, pull);
      const sets = await setsOf(ctx, id, pull);
      await ctx.repos.workouts.updateSet(sets[0]!.id, {
        completed: true,
        completedAt: '2026-12-01T10:00:00.000Z',
      });
      await ctx.repos.workouts.setSetAccessories(sets[1]!.id, [CHALK]);
      const first = await ctx.services.startTrackingAccessories(id);
      expect(accOf(first.exercises[0]!.sets)).toEqual([[], [CHALK], [STRAPS, CHALK]]);
      const again = await ctx.services.startTrackingAccessories(id);
      expect(accOf(again.exercises[0]!.sets)).toEqual([[], [CHALK], [STRAPS, CHALK]]);
    });

    it('rejects a finished or unknown workout', async () => {
      const ctx = await setup();
      const pull = await ctx.exercise('Remo', 'pull');
      const done = await ctx.past(pull, [{ kg: 50, reps: 10 }]);
      await expect(ctx.services.startTrackingAccessories(done)).rejects.toBeInstanceOf(
        ValidationError,
      );
      await expect(ctx.services.startTrackingAccessories('nope')).rejects.toBeInstanceOf(
        NotFoundError,
      );
    });
  });

  describe('setSetAccessory (AC-1a drag)', () => {
    async function fourSets(ctx: Ctx) {
      const pull = await ctx.exercise('Remo', 'pull');
      const other = await ctx.exercise('Dominadas', 'pull');
      await ctx.show(STRAPS, CHALK);
      const w = await ctx.repos.workouts.create({
        kind: 'free',
        name: 'Libre',
        startedAt: ctx.now().toISOString(),
        accessoriesTracked: true,
        exercises: [pull, other].map((exerciseId) => ({
          exerciseId,
          plannedSets: 4,
          plannedReps: '',
          plannedSetReps: ['10', '10', '10', '10'],
          sets: [0, 1, 2, 3].map(() => ({ weightKg: 40, accessoryIds: [STRAPS] })),
        })),
      });
      const sets = w.exercises[0]!.sets;
      const otherSets = w.exercises[1]!.sets;
      return { w, sets, otherSets };
    }

    it('changes the set and every pending set after it, not the ones before', async () => {
      const ctx = await setup();
      const { w, sets } = await fourSets(ctx);
      const result = await ctx.services.setSetAccessory(sets[1]!.id, CHALK, true);
      expect(accOf(result)).toEqual([[STRAPS], [STRAPS, CHALK], [STRAPS, CHALK], [STRAPS, CHALK]]);
      const off = await ctx.services.setSetAccessory(sets[2]!.id, STRAPS, false);
      expect(accOf(off)).toEqual([[STRAPS], [STRAPS, CHALK], [CHALK], [CHALK]]);
      expect(off.map((s) => s.id)).toEqual(sets.map((s) => s.id));
      expect(accOf(await setsOf(ctx, w.id, w.exercises[0]!.exerciseId))).toEqual(accOf(off));
    });

    it('does not change completed sets after the touched one, but does change the touched one', async () => {
      const ctx = await setup();
      const { sets } = await fourSets(ctx);
      for (const i of [1, 2]) {
        await ctx.repos.workouts.updateSet(sets[i]!.id, {
          completed: true,
          completedAt: '2026-12-01T10:00:00.000Z',
        });
      }
      // Set 0 is pending: it changes, the completed 1 and 2 stay, the pending 3 follows.
      const result = await ctx.services.setSetAccessory(sets[0]!.id, STRAPS, false);
      expect(accOf(result)).toEqual([[], [STRAPS], [STRAPS], []]);
      // Touching a completed set (after undoing the check in the app) changes it and what follows.
      const second = await ctx.services.setSetAccessory(sets[1]!.id, CHALK, true);
      expect(accOf(second)).toEqual([[], [STRAPS, CHALK], [STRAPS], [CHALK]]);
    });

    it('never touches another exercise of the workout, nor earlier sets', async () => {
      const ctx = await setup();
      const { w, sets, otherSets } = await fourSets(ctx);
      await ctx.services.setSetAccessory(sets[0]!.id, STRAPS, false);
      expect(accOf(await setsOf(ctx, w.id, w.exercises[1]!.exerciseId))).toEqual(
        otherSets.map(() => [STRAPS]),
      );
      const last = await ctx.services.setSetAccessory(sets[3]!.id, CHALK, true);
      expect(accOf(last)).toEqual([[], [], [], [CHALK]]);
    });

    it('turning on what is already on, or off what is off, changes nothing', async () => {
      const ctx = await setup();
      const { sets } = await fourSets(ctx);
      const same = await ctx.services.setSetAccessory(sets[0]!.id, STRAPS, true);
      expect(accOf(same)).toEqual([[STRAPS], [STRAPS], [STRAPS], [STRAPS]]);
      const none = await ctx.services.setSetAccessory(sets[0]!.id, CHALK, false);
      expect(accOf(none)).toEqual([[STRAPS], [STRAPS], [STRAPS], [STRAPS]]);
    });

    it('rejects an unknown set or accessory', async () => {
      const ctx = await setup();
      const { sets } = await fourSets(ctx);
      await expect(ctx.services.setSetAccessory('nope', STRAPS, true)).rejects.toBeInstanceOf(
        NotFoundError,
      );
      await expect(ctx.services.setSetAccessory(sets[0]!.id, 'nope', true)).rejects.toBeInstanceOf(
        NotFoundError,
      );
    });
  });

  describe('starting and adding give the sets their accessories', () => {
    it('startWorkoutFromDay with the switch on: "como la última vez", tracked', async () => {
      const ctx = await setup();
      const pull = await ctx.exercise('Remo', 'pull');
      const squat = await ctx.exercise('Sentadilla', 'squat');
      await ctx.show(STRAPS, CHALK, BELT);
      await ctx.past(pull, [
        { kg: 50, reps: 10, acc: [STRAPS, CHALK] },
        { kg: 50, reps: 10, acc: [STRAPS] },
      ]);
      const day = await ctx.dayOf(pull, squat);
      await ctx.enable();
      const w = await ctx.services.startWorkoutFromDay(day.id);
      expect(w.accessoriesTracked).toBe(true);
      expect(accOf(w.exercises[0]!.sets)).toEqual([[STRAPS, CHALK], [STRAPS], [STRAPS]]);
      // Never done: all its accessories on.
      expect(accOf(w.exercises[1]!.sets)).toEqual([[BELT], [BELT], [BELT]]);
      expect(accOf((await ctx.repos.workouts.getById(w.id))!.exercises[0]!.sets)).toEqual(
        accOf(w.exercises[0]!.sets),
      );
    });

    it('with the switch off nothing carries accessories and the workout is not tracked', async () => {
      const ctx = await setup();
      const pull = await ctx.exercise('Remo', 'pull');
      await ctx.show(STRAPS);
      const day = await ctx.dayOf(pull);
      const w = await ctx.services.startWorkoutFromDay(day.id);
      expect('accessoriesTracked' in w).toBe(false);
      expect(accOf(w.exercises[0]!.sets)).toEqual([[], [], []]);
      const added = await ctx.services.addExercisesToWorkout(w.id, [pull]);
      expect('accessoriesTracked' in added).toBe(false);
      expect(accOf(added.exercises[1]!.sets)).toEqual([[]]);
    });

    it('startFreeWorkout marks it tracked when the switch is on', async () => {
      const ctx = await setup();
      await ctx.enable();
      const w = await ctx.services.startFreeWorkout();
      expect(w.accessoriesTracked).toBe(true);
    });

    it('addExercisesToWorkout: sets by position of the last time, in a tracked workout', async () => {
      const ctx = await setup();
      const pull = await ctx.exercise('Remo', 'pull');
      await ctx.show(STRAPS, CHALK);
      await ctx.past(pull, [
        { kg: 50, reps: 10, acc: [CHALK] },
        { kg: 50, reps: 10, acc: [STRAPS] },
      ]);
      await ctx.enable();
      const free = await ctx.services.startFreeWorkout();
      // The switch is turned off afterwards: the workout is tracked all the same.
      await ctx.repos.settings.update({ accessoriesEnabled: false });
      const w = await ctx.services.addExercisesToWorkout(free.id, [pull]);
      expect(accOf(w.exercises[0]!.sets)).toEqual([[CHALK], [STRAPS]]);
    });

    it('addExercisesToWorkout with the switch turned on mid-workout tracks it first', async () => {
      const ctx = await setup();
      const pull = await ctx.exercise('Remo', 'pull');
      const other = await ctx.exercise('Dominadas', 'pull');
      await ctx.show(STRAPS);
      const free = await ctx.services.startFreeWorkout();
      const first = await ctx.services.addExercisesToWorkout(free.id, [pull]);
      expect(accOf(first.exercises[0]!.sets)).toEqual([[]]);
      await ctx.enable();
      const second = await ctx.services.addExercisesToWorkout(free.id, [other]);
      expect(second.accessoriesTracked).toBe(true);
      // The earlier pending set got its start too.
      expect(accOf(second.exercises[0]!.sets)).toEqual([[STRAPS]]);
      expect(accOf(second.exercises[1]!.sets)).toEqual([[STRAPS]]);
    });

    it('repeatFreeWorkout gives the repeated exercises their accessories', async () => {
      const ctx = await setup();
      const pull = await ctx.exercise('Remo', 'pull');
      await ctx.show(STRAPS, CHALK);
      await ctx.enable();
      const source = await ctx.services.startFreeWorkout();
      await ctx.services.addExercisesToWorkout(source.id, [pull]);
      const detail = (await ctx.repos.workouts.getById(source.id))!;
      const sets = detail.exercises[0]!.sets;
      await ctx.services.setSetAccessory(sets[0]!.id, CHALK, false);
      await ctx.repos.workouts.updateSet(sets[0]!.id, {
        completed: true,
        completedAt: ctx.now().toISOString(),
      });
      await ctx.services.finishWorkout(source.id);
      const target = await ctx.services.startFreeWorkout();
      const repeated = await ctx.services.repeatFreeWorkout(target.id, source.id);
      expect(repeated.accessoriesTracked).toBe(true);
      expect(accOf(repeated.exercises[0]!.sets)).toEqual([[STRAPS]]);
    });
  });

  describe('Progreso filter (AC-4b)', () => {
    async function history(ctx: Ctx) {
      const pull = await ctx.exercise('Remo', 'pull');
      await ctx.show(STRAPS, CHALK);
      const a = await ctx.past(
        pull,
        [
          { kg: 60, reps: 10, acc: [STRAPS] },
          { kg: 50, reps: 10 },
        ],
        true,
      );
      const b = await ctx.past(pull, [{ kg: 70, reps: 5 }], true);
      const c = await ctx.past(pull, [{ kg: 55, reps: 8, acc: [STRAPS, CHALK] }], true);
      return { pull, a, b, c };
    }

    it('getAccessoryFilters lists accessories used in some completed sets and missing in others', async () => {
      const ctx = await setup();
      const { pull } = await history(ctx);
      expect((await ctx.services.getAccessoryFilters(pull)).map((x) => x.id)).toEqual([
        STRAPS,
        CHALK,
      ]);
    });

    it('is empty when every set used it, or none did, or the sets are not completed', async () => {
      const ctx = await setup();
      const pull = await ctx.exercise('Remo', 'pull');
      expect(await ctx.services.getAccessoryFilters(pull)).toEqual([]);
      await ctx.past(pull, [{ kg: 60, reps: 10, acc: [STRAPS] }]);
      await ctx.past(pull, [{ kg: 60, reps: 10, acc: [STRAPS] }]);
      expect(await ctx.services.getAccessoryFilters(pull)).toEqual([]);
      await ctx.past(pull, [{ kg: 60, reps: 10, done: false }]);
      expect(await ctx.services.getAccessoryFilters(pull)).toEqual([]);
    });

    it('includes deleted accessories (their history exists)', async () => {
      const ctx = await setup();
      const pull = await ctx.exercise('Remo', 'pull');
      const mine = await ctx.repos.accessories.create({ name: 'Mi cosa' });
      await ctx.past(pull, [
        { kg: 60, reps: 10, acc: [mine.id] },
        { kg: 60, reps: 10 },
      ]);
      await ctx.repos.accessories.delete(mine.id);
      expect((await ctx.services.getAccessoryFilters(pull)).map((x) => [x.id, x.name])).toEqual([
        [mine.id, 'Mi cosa'],
      ]);
    });

    it('without filter, progress is exactly as before', async () => {
      const ctx = await setup();
      const { pull, a, b, c } = await history(ctx);
      const all = await ctx.services.getExerciseProgress(pull);
      const none = await ctx.services.getExerciseProgress(pull, {});
      expect(none).toEqual(all);
      expect(all.map((p) => [p.workoutId, p.bestWeightKg, p.volumeKg, p.sets.length])).toEqual([
        [a, 60, 1100, 2],
        [b, 70, 350, 1],
        [c, 55, 440, 1],
      ]);
    });

    it('"Con X" keeps only the sets that used it and drops sessions left without sets', async () => {
      const ctx = await setup();
      const { pull, a, c } = await history(ctx);
      const withStraps = await ctx.services.getExerciseProgress(pull, {
        filter: { accessoryId: STRAPS, with: true },
      });
      expect(
        withStraps.map((p) => [p.workoutId, p.bestWeightKg, p.volumeKg, p.sets.length]),
      ).toEqual([
        [a, 60, 600, 1],
        [c, 55, 440, 1],
      ]);
      const withChalk = await ctx.services.getExerciseProgress(pull, {
        filter: { accessoryId: CHALK, with: true },
      });
      expect(withChalk.map((p) => p.workoutId)).toEqual([c]);
    });

    it('"Sin X" keeps only the sets that did not', async () => {
      const ctx = await setup();
      const { pull, a, b } = await history(ctx);
      const without = await ctx.services.getExerciseProgress(pull, {
        filter: { accessoryId: STRAPS, with: false },
      });
      expect(without.map((p) => [p.workoutId, p.bestWeightKg, p.volumeKg, p.sets.length])).toEqual([
        [a, 50, 500, 1],
        [b, 70, 350, 1],
      ]);
      expect(without[0]!.bestE1rmKg).toBeCloseTo(50 * (1 + 10 / 30));
    });

    it('a timed exercise filters its best time set too', async () => {
      const ctx = await setup();
      const plank = (
        await ctx.repos.exercises.create({
          name: 'Plancha',
          muscleGroup: 'core',
          trackingType: 'time',
        })
      ).id;
      await ctx.show(WRAPS);
      await ctx.past(plank, [{ sec: 60, acc: [WRAPS] }, { sec: 40 }]);
      const withWraps = await ctx.services.getExerciseProgress(plank, {
        filter: { accessoryId: WRAPS, with: true },
      });
      expect(withWraps[0]?.bestTimeSet).toEqual({ durationSeconds: 60 });
      const without = await ctx.services.getExerciseProgress(plank, {
        filter: { accessoryId: WRAPS, with: false },
      });
      expect(without[0]?.bestTimeSet).toEqual({ durationSeconds: 40 });
    });
  });

  describe('records by combination (AC-4b)', () => {
    const prs = async (ctx: Ctx, workoutId: ID) =>
      (await ctx.services.getWorkoutSummary(workoutId)).personalRecords.map((r) => [
        r.type,
        r.valueKg,
        r.previousKg,
        r.accessoryIds,
      ]);

    it('a tracked set beats the earlier sets with the same combination, not the absolute record', async () => {
      const ctx = await setup();
      const bench = await ctx.exercise('Banca', 'push_upper');
      await ctx.past(bench, [{ kg: 100, reps: 5 }], false); // before accessories: "sin accesorios"
      const withStraps = await ctx.past(bench, [{ kg: 120, reps: 5, acc: [STRAPS] }]);
      // First time with that combination, but a new absolute record.
      expect((await prs(ctx, withStraps)).map((r) => r.slice(0, 3))).toEqual([
        ['weight', 120, 100],
        ['e1rm', 120 * (1 + 5 / 30), 100 * (1 + 5 / 30)],
      ]);
      expect((await prs(ctx, withStraps)).every((r) => r[3] === undefined)).toBe(true);

      const bare = await ctx.past(bench, [
        { kg: 105, reps: 5 },
        { kg: 110, reps: 5, acc: [STRAPS] },
      ]);
      expect(await prs(ctx, bare)).toEqual([
        ['weight', 105, 100, []],
        ['e1rm', 105 * (1 + 5 / 30), 100 * (1 + 5 / 30), []],
      ]);
    });

    it('the combination key is the sorted ids; the same set is never reported twice', async () => {
      const ctx = await setup();
      const bench = await ctx.exercise('Banca', 'push_upper');
      await ctx.past(bench, [{ kg: 100, reps: 5, acc: [STRAPS, CHALK] }]);
      await ctx.past(bench, [{ kg: 130, reps: 5 }]);
      // Beats the [STRAPS, CHALK] best (100) but not the absolute (130): combination record.
      const first = await ctx.past(bench, [{ kg: 110, reps: 5, acc: [CHALK, STRAPS] }]);
      expect(await prs(ctx, first)).toEqual([
        ['weight', 110, 100, [CHALK, STRAPS].sort()],
        ['e1rm', 110 * (1 + 5 / 30), 100 * (1 + 5 / 30), [CHALK, STRAPS].sort()],
      ]);
      // Beats the absolute too: only the absolute record is reported.
      const second = await ctx.past(bench, [{ kg: 140, reps: 5, acc: [STRAPS, CHALK] }]);
      expect((await prs(ctx, second)).map((r) => [r[0], r[1], r[2], r[3]])).toEqual([
        ['weight', 140, 130, undefined],
        ['e1rm', 140 * (1 + 5 / 30), 130 * (1 + 5 / 30), undefined],
      ]);
    });

    it('a different combination is a different group', async () => {
      const ctx = await setup();
      const bench = await ctx.exercise('Banca', 'push_upper');
      await ctx.past(bench, [{ kg: 100, reps: 5, acc: [STRAPS] }]);
      await ctx.past(bench, [{ kg: 130, reps: 5 }]);
      const w = await ctx.past(bench, [{ kg: 105, reps: 5, acc: [STRAPS, CHALK] }]);
      // Nothing earlier with exactly [STRAPS, CHALK]: no record.
      expect(await prs(ctx, w)).toEqual([]);
    });

    it('a workout without the flag reports no combination records, as before', async () => {
      const ctx = await setup();
      const bench = await ctx.exercise('Banca', 'push_upper');
      await ctx.past(bench, [{ kg: 100, reps: 5 }], false);
      await ctx.past(bench, [{ kg: 130, reps: 5 }], false);
      const w = await ctx.past(bench, [{ kg: 110, reps: 5 }], false);
      expect(await prs(ctx, w)).toEqual([]);
    });

    it('timed exercises compete by combination too, with the previous time of that combination', async () => {
      const ctx = await setup();
      const plank = (
        await ctx.repos.exercises.create({
          name: 'Plancha',
          muscleGroup: 'core',
          trackingType: 'time',
        })
      ).id;
      await ctx.past(plank, [{ sec: 30 }]);
      await ctx.past(plank, [{ sec: 60, acc: [WRAPS] }]);
      const w = await ctx.past(plank, [{ sec: 40 }]);
      const records = (await ctx.services.getWorkoutSummary(w)).personalRecords;
      expect(records).toEqual([
        {
          exerciseId: plank,
          exerciseName: 'Plancha',
          type: 'time',
          valueKg: 0,
          durationSeconds: 40,
          previousTime: { durationSeconds: 30 },
          accessoryIds: [],
        },
      ]);
    });

    it('a combination record is not "the" record a deleted workout held', async () => {
      const ctx = await setup();
      const bench = await ctx.exercise('Banca', 'push_upper');
      await ctx.past(bench, [{ kg: 100, reps: 5 }]);
      await ctx.past(bench, [{ kg: 130, reps: 5, acc: [STRAPS] }]);
      const w = await ctx.past(bench, [{ kg: 105, reps: 5 }]);
      expect((await prs(ctx, w)).length).toBe(2);
      expect(await ctx.services.getDeletionImpact(w)).toEqual([]);
    });
  });

  describe('summary', () => {
    it('bestSetAccessoryIds is the accessories of the set behind the best set (tracked workouts)', async () => {
      const ctx = await setup();
      const pull = await ctx.exercise('Remo', 'pull');
      const w = await ctx.past(pull, [
        { kg: 50, reps: 10, acc: [CHALK] },
        { kg: 80, reps: 5, acc: [STRAPS, CHALK] },
        { kg: 60, reps: 10 },
      ]);
      const [item] = (await ctx.services.getWorkoutSummary(w)).exercises;
      expect(item?.bestSet).toMatchObject({ weightKg: 80, reps: 5 });
      expect(item?.bestSetAccessoryIds).toEqual([STRAPS, CHALK]);
    });

    it('is [] when the best set had none, follows timed best sets, and is absent when untracked or nothing was done', async () => {
      const ctx = await setup();
      const pull = await ctx.exercise('Remo', 'pull');
      const bare = await ctx.past(pull, [
        { kg: 80, reps: 5 },
        { kg: 50, reps: 10, acc: [STRAPS] },
      ]);
      expect(
        (await ctx.services.getWorkoutSummary(bare)).exercises[0]?.bestSetAccessoryIds,
      ).toEqual([]);
      const old = await ctx.past(pull, [{ kg: 80, reps: 5 }], false);
      expect(
        'bestSetAccessoryIds' in (await ctx.services.getWorkoutSummary(old)).exercises[0]!,
      ).toBe(false);
      const nothing = await ctx.past(pull, [{ kg: 80, reps: 5, done: false }]);
      expect(
        'bestSetAccessoryIds' in (await ctx.services.getWorkoutSummary(nothing)).exercises[0]!,
      ).toBe(false);
      const plank = (
        await ctx.repos.exercises.create({
          name: 'Plancha',
          muscleGroup: 'core',
          trackingType: 'time',
        })
      ).id;
      const timed = await ctx.past(plank, [{ sec: 30 }, { sec: 45, acc: [WRAPS] }]);
      expect(
        (await ctx.services.getWorkoutSummary(timed)).exercises[0]?.bestSetAccessoryIds,
      ).toEqual([WRAPS]);
    });
  });
});
