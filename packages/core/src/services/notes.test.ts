import { type ID, type Repositories } from '../contracts';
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

const DAY = 24 * 60 * 60 * 1000;

describe.each(BACKENDS)('notes of the day on %s', (_name, build) => {
  async function setup() {
    let current = new Date(2026, 10, 2, 10, 0);
    const now = () => new Date((current = new Date(current.getTime() + 60_000)));
    const repos = await build(now);
    const services = createDomainServices(repos, { now });
    const advance = (ms: number) => {
      current = new Date(current.getTime() + ms);
    };
    const exercise = async (name: string, timed = false) =>
      (
        await repos.exercises.create({
          name,
          muscleGroup: 'chest',
          ...(timed ? { trackingType: 'time' as const } : {}),
        })
      ).id;
    /** Completes the first set of every exercise of a workout in progress (reps or seconds). */
    const train = async (workoutId: ID) => {
      const detail = (await repos.workouts.getById(workoutId))!;
      for (const we of detail.exercises) {
        const timed = we.plannedSetDurations !== undefined;
        await services.completeSet(
          we.sets[0]!.id,
          timed ? { durationSeconds: 30 } : { weightKg: 50, reps: 8 },
        );
      }
    };
    /** A finished free workout with the exercises, the notes (by position) and one set each. */
    const session = async (exerciseIds: ID[], notes: (string | undefined)[]) => {
      const w = await services.startFreeWorkout();
      await services.addExercisesToWorkout(w.id, exerciseIds);
      const detail = (await repos.workouts.getById(w.id))!;
      for (const [i, we] of detail.exercises.entries()) {
        const note = notes[i];
        if (note !== undefined) await repos.workouts.updateWorkoutExercise(we.id, { note });
      }
      await train(w.id);
      await services.finishWorkout(w.id);
      advance(DAY);
      return w.id;
    };
    return { repos, services, exercise, advance, train, session };
  }

  describe('PreviousPerformance.note', () => {
    it('is the note of the last finished session', async () => {
      const ctx = await setup();
      const press = await ctx.exercise('Press');
      await ctx.session([press], ['vieja']);
      const last = await ctx.session([press], ['subí el agarre']);
      const prev = await ctx.services.getPreviousPerformance(press);
      expect(prev).toMatchObject({ workoutId: last, note: 'subí el agarre' });
    });

    it('is undefined when that session has none: an older note is never looked up', async () => {
      const ctx = await setup();
      const press = await ctx.exercise('Press');
      await ctx.session([press], ['vieja']);
      const last = await ctx.session([press], [undefined]);
      const prev = await ctx.services.getPreviousPerformance(press);
      expect(prev?.workoutId).toBe(last);
      expect(prev && 'note' in prev).toBe(false);
    });

    it('ignores deleted workouts and the one in progress; honours excludeWorkoutId', async () => {
      const ctx = await setup();
      const press = await ctx.exercise('Press');
      const first = await ctx.session([press], ['primera']);
      const deleted = await ctx.session([press], ['borrada']);
      await ctx.repos.workouts.softDelete(deleted);
      expect((await ctx.services.getPreviousPerformance(press))?.note).toBe('primera');

      const live = await ctx.services.startFreeWorkout();
      await ctx.services.addExercisesToWorkout(live.id, [press]);
      const we = (await ctx.repos.workouts.getById(live.id))!.exercises[0]!;
      await ctx.repos.workouts.updateWorkoutExercise(we.id, { note: 'en curso' });
      expect((await ctx.services.getPreviousPerformance(press))?.note).toBe('primera');
      expect(
        await ctx.services.getPreviousPerformance(press, { excludeWorkoutId: first }),
      ).toBeNull();
    });

    it('works for timed exercises', async () => {
      const ctx = await setup();
      const plank = await ctx.exercise('Plancha', true);
      await ctx.session([plank], ['aguanté 30 s']);
      const prev = await ctx.services.getPreviousPerformance(plank);
      expect(prev?.note).toBe('aguanté 30 s');
      expect(prev?.sets[0]?.durationSeconds).toBe(30);
    });

    it('is per exercise inside the same workout', async () => {
      const ctx = await setup();
      const [a, b] = [await ctx.exercise('A'), await ctx.exercise('B')];
      await ctx.session([a, b], ['nota A', undefined]);
      expect((await ctx.services.getPreviousPerformance(a))?.note).toBe('nota A');
      expect((await ctx.services.getPreviousPerformance(b))?.note).toBeUndefined();
    });
  });

  describe('WorkoutSummaryExercise.note and ExerciseProgressPoint.note', () => {
    it('shows each exercise note in the summary and the history', async () => {
      const ctx = await setup();
      const [a, b] = [await ctx.exercise('A'), await ctx.exercise('B')];
      const first = await ctx.session([a, b], ['uno', 'dos']);
      const second = await ctx.session([a, b], [undefined, 'tres']);

      const summary = await ctx.services.getWorkoutSummary(first);
      expect(summary.exercises.map((e) => [e.exerciseId, e.note])).toEqual([
        [a, 'uno'],
        [b, 'dos'],
      ]);
      const none = await ctx.services.getWorkoutSummary(second);
      expect('note' in none.exercises[0]!).toBe(false);
      expect(none.exercises[1]?.note).toBe('tres');

      const progress = await ctx.services.getExerciseProgress(a);
      expect(progress.map((p) => [p.workoutId, p.note])).toEqual([
        [first, 'uno'],
        [second, undefined],
      ]);
      expect('note' in progress[1]!).toBe(false);
    });

    it('a note edited from the summary (finished workout) shows up everywhere', async () => {
      const ctx = await setup();
      const press = await ctx.exercise('Press');
      const id = await ctx.session([press], [undefined]);
      const we = (await ctx.repos.workouts.getById(id))!.exercises[0]!;
      await ctx.repos.workouts.updateWorkoutExercise(we.id, { note: '  tardía  ' });
      expect((await ctx.services.getWorkoutSummary(id)).exercises[0]?.note).toBe('tardía');
      expect((await ctx.services.getExerciseProgress(press))[0]?.note).toBe('tardía');
      expect((await ctx.services.getPreviousPerformance(press))?.note).toBe('tardía');
    });

    it('deleted workouts feed neither the history nor the previous performance', async () => {
      const ctx = await setup();
      const press = await ctx.exercise('Press');
      const kept = await ctx.session([press], ['queda']);
      const gone = await ctx.session([press], ['borrada']);
      await ctx.repos.workouts.softDelete(gone);
      const progress = await ctx.services.getExerciseProgress(press);
      expect(progress.map((p) => [p.workoutId, p.note])).toEqual([[kept, 'queda']]);
    });
  });

  describe('where the note lives', () => {
    it('a routine workout starts with no note and does not copy anything', async () => {
      const ctx = await setup();
      const press = await ctx.exercise('Press');
      const routine = await ctx.repos.routines.create({ name: 'R' });
      const day = await ctx.repos.routines.addDay(routine.id, { name: 'D' });
      await ctx.repos.routines.addPlannedExercises(day.id, [
        { exerciseId: press, notes: 'vieja nota planificada' },
      ]);
      await ctx.repos.exercises.setNotes(press, 'nota fija');
      const w = await ctx.services.startWorkoutFromDay(day.id);
      expect(w.exercises[0]).not.toHaveProperty('note');
      expect(w.exercises[0]).not.toHaveProperty('notes');
      // the fixed note is the exercise's own, untouched
      expect((await ctx.repos.exercises.getById(press))?.notes).toBe('nota fija');
    });

    it('each member of a group has its own note, and they reach the summary and the next session', async () => {
      const ctx = await setup();
      const [a, b, c] = [await ctx.exercise('A'), await ctx.exercise('B'), await ctx.exercise('C')];
      const routine = await ctx.repos.routines.create({ name: 'R' });
      const day = await ctx.repos.routines.addDay(routine.id, { name: 'D' });
      const planned = await ctx.repos.routines.addPlannedExercises(
        day.id,
        [a, b, c].map((exerciseId) => ({ exerciseId })),
      );
      await ctx.repos.routines.createPlannedGroup(day.id, [planned[0]!.id, planned[1]!.id]);
      const w = await ctx.services.startWorkoutFromDay(day.id);
      expect(w.exercises.filter((e) => e.groupId !== undefined)).toHaveLength(2);
      const byExercise = (id: ID) => w.exercises.find((e) => e.exerciseId === id)!;
      await ctx.repos.workouts.updateWorkoutExercise(byExercise(a).id, { note: 'nota de A' });
      await ctx.repos.workouts.updateWorkoutExercise(byExercise(b).id, { note: 'nota de B' });
      await ctx.train(w.id);
      await ctx.services.finishWorkout(w.id);

      const summary = await ctx.services.getWorkoutSummary(w.id);
      const grouped = summary.exercises.filter((e) => e.groupId !== undefined);
      expect(grouped.map((e) => [e.groupLabel, e.note])).toEqual([
        ['A1', 'nota de A'],
        ['A2', 'nota de B'],
      ]);
      expect(summary.exercises.find((e) => e.exerciseId === c)?.note).toBeUndefined();
      expect((await ctx.services.getPreviousPerformance(a))?.note).toBe('nota de A');
      expect((await ctx.services.getPreviousPerformance(b))?.note).toBe('nota de B');
      expect((await ctx.services.getPreviousPerformance(c))?.note).toBeUndefined();
    });

    it('works for exercises added mid-workout and for free workouts', async () => {
      const ctx = await setup();
      const [a, b] = [await ctx.exercise('A'), await ctx.exercise('B')];
      const w = await ctx.services.startFreeWorkout();
      await ctx.services.addExercisesToWorkout(w.id, [a]);
      const added = await ctx.services.addExercisesToWorkout(w.id, [b], { afterOrder: 0 });
      const we = added.exercises.find((e) => e.exerciseId === b)!;
      expect(we.origin).toBe('added');
      await ctx.repos.workouts.updateWorkoutExercise(we.id, { note: 'agregado en el momento' });
      await ctx.train(w.id);
      await ctx.services.finishWorkout(w.id);
      expect((await ctx.services.getWorkoutSummary(w.id)).exercises[1]?.note).toBe(
        'agregado en el momento',
      );
      expect((await ctx.services.getPreviousPerformance(b))?.note).toBe('agregado en el momento');
      expect((await ctx.services.getPreviousPerformance(a))?.note).toBeUndefined();
    });
  });
});
