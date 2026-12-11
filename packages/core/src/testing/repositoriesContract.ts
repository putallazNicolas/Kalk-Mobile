/**
 * Reusable behavioural suite for any `Repositories` implementation (in-memory, SQLite, ...).
 * Not exported from the package index: it relies on Jest globals.
 */
import {
  DEFAULT_SETTINGS,
  LOCAL_USER_ID,
  NotFoundError,
  ValidationError,
  WORKOUT_NAME_MAX_LENGTH,
  FIXED_NOTE_MAX_LENGTH,
  TODAY_NOTE_MAX_LENGTH,
  type Repositories,
  type NewWorkoutExerciseInput,
  type NewWorkoutInput,
} from '../contracts';
import type { WeeksSnapshot } from '../weeks';

export interface RepositoriesFactoryOptions {
  seed: boolean;
  /** Strictly increasing clock (one second per call). */
  now: () => Date;
}

export type RepositoriesFactory = (
  options: RepositoriesFactoryOptions,
) => Repositories | Promise<Repositories>;

function makeClock(): () => Date {
  let tick = 0;
  const base = Date.UTC(2026, 0, 1);
  return () => new Date(base + 1000 * tick++);
}

export function describeRepositoriesContract(name: string, factory: RepositoriesFactory): void {
  describe(`Repositories contract: ${name}`, () => {
    const make = async (seed = false): Promise<Repositories> => factory({ seed, now: makeClock() });

    // -----------------------------------------------------------------------
    describe('exercises', () => {
      it('create makes a custom exercise owned by the local user', async () => {
        const r = await make();
        const e = await r.exercises.create({
          name: '  Curl 21  ',
          muscleGroup: 'biceps',
          equipment: 'barbell',
        });
        expect(e).toMatchObject({
          name: 'Curl 21',
          muscleGroup: 'biceps',
          equipment: 'barbell',
          isCustom: true,
          ownerId: LOCAL_USER_ID,
          createdBy: LOCAL_USER_ID,
        });
        expect(e.id).toBeTruthy();
        expect(new Date(e.createdAt).toISOString()).toBe(e.createdAt);
        expect(await r.exercises.getById(e.id)).toEqual(e);
      });

      it('create without equipment leaves it absent', async () => {
        const r = await make();
        const e = await r.exercises.create({ name: 'X', muscleGroup: 'core' });
        expect('equipment' in e).toBe(false);
      });

      it('create rejects an empty name', async () => {
        const r = await make();
        await expect(
          r.exercises.create({ name: '   ', muscleGroup: 'core' }),
        ).rejects.toBeInstanceOf(ValidationError);
      });

      it('getById returns null for unknown ids; getByIds skips them and keeps order', async () => {
        const r = await make();
        const a = await r.exercises.create({ name: 'A', muscleGroup: 'core' });
        const b = await r.exercises.create({ name: 'B', muscleGroup: 'core' });
        expect(await r.exercises.getById('nope')).toBeNull();
        const got = await r.exercises.getByIds([b.id, 'nope', a.id]);
        expect(got.map((e) => e.id)).toEqual([b.id, a.id]);
      });

      it('list sorts by name, accent- and case-insensitively', async () => {
        const r = await make();
        for (const name of ['zeta', 'Ábaco', 'beta', 'Alfa']) {
          await r.exercises.create({ name, muscleGroup: 'core' });
        }
        expect((await r.exercises.list()).map((e) => e.name)).toEqual([
          'Ábaco',
          'Alfa',
          'beta',
          'zeta',
        ]);
      });

      it('list filters by muscle group and by accent-insensitive search', async () => {
        const r = await make();
        await r.exercises.create({ name: 'Press banca', muscleGroup: 'chest' });
        await r.exercises.create({ name: 'Press militar', muscleGroup: 'shoulders' });
        await r.exercises.create({ name: 'Curl de bíceps', muscleGroup: 'biceps' });
        expect((await r.exercises.list({ search: 'PRESS' })).map((e) => e.name)).toEqual([
          'Press banca',
          'Press militar',
        ]);
        expect((await r.exercises.list({ search: 'biceps' })).map((e) => e.name)).toEqual([
          'Curl de bíceps',
        ]);
        expect(
          (await r.exercises.list({ search: 'press', muscleGroup: 'chest' })).map((e) => e.name),
        ).toEqual(['Press banca']);
        expect(await r.exercises.list({ muscleGroup: 'calves' })).toEqual([]);
        expect(await r.exercises.list({ search: 'zzz' })).toEqual([]);
      });

      it('update patches fields; null clears equipment; absent leaves unchanged', async () => {
        const r = await make();
        const e = await r.exercises.create({
          name: 'Old',
          muscleGroup: 'core',
          equipment: 'cable',
        });
        const u1 = await r.exercises.update(e.id, { name: 'New' });
        expect(u1).toMatchObject({ name: 'New', muscleGroup: 'core', equipment: 'cable' });
        const u2 = await r.exercises.update(e.id, { equipment: null, muscleGroup: 'back' });
        expect(u2.muscleGroup).toBe('back');
        expect(u2.equipment).toBeUndefined();
        expect((await r.exercises.getById(e.id))?.equipment).toBeUndefined();
      });

      it('update validates and reports unknown ids', async () => {
        const r = await make();
        const e = await r.exercises.create({ name: 'A', muscleGroup: 'core' });
        await expect(r.exercises.update(e.id, { name: ' ' })).rejects.toBeInstanceOf(
          ValidationError,
        );
        await expect(r.exercises.update('nope', { name: 'B' })).rejects.toBeInstanceOf(
          NotFoundError,
        );
      });

      it('setNotes sets, trims and clears the fixed note of any exercise, catalog included', async () => {
        const r = await make(true);
        const squat = (await r.exercises.list({ search: 'sentadilla' }))[0]!;
        const set = await r.exercises.setNotes(squat.id, '  pausa abajo  ');
        expect(set.notes).toBe('pausa abajo');
        expect(set.updatedAt > squat.updatedAt).toBe(true);
        expect((await r.exercises.getById(squat.id))?.notes).toBe('pausa abajo');
        const cleared = await r.exercises.setNotes(squat.id, null);
        expect('notes' in cleared).toBe(false);
        expect((await r.exercises.setNotes(squat.id, 'x')).notes).toBe('x');
        expect('notes' in (await r.exercises.setNotes(squat.id, '   '))).toBe(false);

        const custom = await r.exercises.create({ name: 'Mi curl', muscleGroup: 'biceps' });
        expect((await r.exercises.setNotes(custom.id, 'codos')).notes).toBe('codos');
        expect((await r.exercises.setNotes(custom.id, '')).notes).toBeUndefined();
        // only the note (and updatedAt) change
        const after = await r.exercises.getById(custom.id);
        expect({ ...after, updatedAt: '' }).toEqual({ ...custom, updatedAt: '' });
      });

      it('setNotes validates the length (<= FIXED_NOTE_MAX_LENGTH) and the id', async () => {
        const r = await make();
        const e = await r.exercises.create({ name: 'E', muscleGroup: 'core' });
        const max = 'a'.repeat(FIXED_NOTE_MAX_LENGTH);
        expect((await r.exercises.setNotes(e.id, max)).notes).toBe(max);
        await expect(r.exercises.setNotes(e.id, `${max}a`)).rejects.toBeInstanceOf(ValidationError);
        expect((await r.exercises.getById(e.id))?.notes).toBe(max);
        await expect(r.exercises.setNotes('nope', 'x')).rejects.toBeInstanceOf(NotFoundError);
      });

      it('catalog exercises cannot be updated or deleted', async () => {
        const r = await make(true);
        const squat = (await r.exercises.list({ search: 'sentadilla' }))[0];
        expect(squat).toBeDefined();
        expect(squat?.isCustom).toBe(false);
        await expect(r.exercises.update(squat!.id, { name: 'x' })).rejects.toBeInstanceOf(
          ValidationError,
        );
        await expect(r.exercises.delete(squat!.id)).rejects.toBeInstanceOf(ValidationError);
        await expect(r.exercises.archive(squat!.id)).rejects.toBeInstanceOf(ValidationError);
        expect((await r.exercises.getById(squat!.id))?.archived).toBeUndefined();
      });

      it('delete removes unused custom exercises and rejects unknown ids', async () => {
        const r = await make();
        const e = await r.exercises.create({ name: 'A', muscleGroup: 'core' });
        expect(await r.exercises.delete(e.id)).toBe('deleted');
        expect(await r.exercises.getById(e.id)).toBeNull();
        await expect(r.exercises.delete(e.id)).rejects.toBeInstanceOf(NotFoundError);
      });

      it('delete archives exercises used by a planned exercise or a workout', async () => {
        const r = await make();
        const inPlan = await r.exercises.create({ name: 'P', muscleGroup: 'core' });
        const inWorkout = await r.exercises.create({ name: 'W', muscleGroup: 'core' });
        const routine = await r.routines.create({ name: 'R' });
        const day = await r.routines.addDay(routine.id, { name: 'D' });
        await r.routines.addPlannedExercises(day.id, [{ exerciseId: inPlan.id }]);
        expect(await r.exercises.delete(inPlan.id)).toBe('archived');
        expect(await r.exercises.getById(inPlan.id)).toMatchObject({ archived: true });
        expect((await r.routines.getDay(day.id))?.exercises).toHaveLength(1);

        await r.workouts.create(workoutInput([inWorkout.id]));
        expect(await r.exercises.delete(inWorkout.id)).toBe('archived');
        expect((await r.exercises.getByIds([inWorkout.id]))[0]?.archived).toBe(true);
      });

      it('delete removes a custom exercise once nothing references it', async () => {
        const r = await make();
        const e = await r.exercises.create({ name: 'P', muscleGroup: 'core' });
        const routine = await r.routines.create({ name: 'R' });
        const day = await r.routines.addDay(routine.id, { name: 'D' });
        const [planned] = await r.routines.addPlannedExercises(day.id, [{ exerciseId: e.id }]);
        await r.routines.deletePlannedExercise(planned!.id);
        expect(await r.exercises.delete(e.id)).toBe('deleted');
        expect(await r.exercises.getById(e.id)).toBeNull();
      });

      it('create sets updatedAt = createdAt and stores the v2 fields', async () => {
        const r = await make();
        const e = await r.exercises.create({
          name: 'Curl',
          muscleGroup: 'biceps',
          secondaryMuscleGroups: ['forearms', 'biceps', 'forearms', 'back'],
          notes: '  codos pegados  ',
        });
        expect(e.updatedAt).toBe(e.createdAt);
        expect(e.secondaryMuscleGroups).toEqual(['forearms', 'back']);
        expect(e.notes).toBe('codos pegados');
        expect(e.archived).toBeUndefined();
        expect(await r.exercises.getById(e.id)).toEqual(e);
        const plain = await r.exercises.create({ name: 'Plain', muscleGroup: 'core' });
        expect('secondaryMuscleGroups' in plain).toBe(false);
        expect('notes' in plain).toBe(false);
      });

      it('update edits the v2 fields, bumps updatedAt and keeps createdAt', async () => {
        const r = await make();
        const e = await r.exercises.create({
          name: 'Curl',
          muscleGroup: 'biceps',
          secondaryMuscleGroups: ['forearms'],
          notes: 'a',
        });
        const u1 = await r.exercises.update(e.id, {
          secondaryMuscleGroups: ['back', 'back'],
          notes: 'b',
        });
        expect(u1.updatedAt > e.updatedAt).toBe(true);
        expect(u1.createdAt).toBe(e.createdAt);
        expect(u1.secondaryMuscleGroups).toEqual(['back']);
        expect(u1.notes).toBe('b');
        // changing the primary group drops it from the secondary ones
        const u2 = await r.exercises.update(e.id, { muscleGroup: 'back' });
        expect(u2.secondaryMuscleGroups).toBeUndefined();
        const u3 = await r.exercises.update(e.id, { secondaryMuscleGroups: ['core'], notes: null });
        expect(u3.secondaryMuscleGroups).toEqual(['core']);
        expect(u3.notes).toBeUndefined();
        const u4 = await r.exercises.update(e.id, { secondaryMuscleGroups: null });
        expect('secondaryMuscleGroups' in u4).toBe(false);
        await expect(
          r.exercises.update(e.id, { secondaryMuscleGroups: ['nope' as never] }),
        ).rejects.toBeInstanceOf(ValidationError);
      });

      it('validates the exercise name length (<= 60)', async () => {
        const r = await make();
        const ok = await r.exercises.create({ name: 'x'.repeat(60), muscleGroup: 'core' });
        await expect(
          r.exercises.create({ name: 'x'.repeat(61), muscleGroup: 'core' }),
        ).rejects.toBeInstanceOf(ValidationError);
        await expect(r.exercises.update(ok.id, { name: 'y'.repeat(61) })).rejects.toBeInstanceOf(
          ValidationError,
        );
        expect((await r.exercises.update(ok.id, { name: `  ${'y'.repeat(60)}  ` })).name).toBe(
          'y'.repeat(60),
        );
      });

      it('archive hides the exercise from list but keeps getById/getByIds', async () => {
        const r = await make();
        const a = await r.exercises.create({ name: 'A', muscleGroup: 'core' });
        const b = await r.exercises.create({ name: 'B', muscleGroup: 'core' });
        const archived = await r.exercises.archive(a.id);
        expect(archived.archived).toBe(true);
        expect(archived.updatedAt > a.updatedAt).toBe(true);
        expect((await r.exercises.list()).map((e) => e.name)).toEqual(['B']);
        expect((await r.exercises.list({ includeArchived: true })).map((e) => e.name)).toEqual([
          'A',
          'B',
        ]);
        expect((await r.exercises.list({ search: 'a' })).map((e) => e.name)).toEqual([]);
        expect((await r.exercises.getById(a.id))?.archived).toBe(true);
        expect((await r.exercises.getByIds([b.id, a.id])).map((e) => e.name)).toEqual(['B', 'A']);
        await expect(r.exercises.archive('nope')).rejects.toBeInstanceOf(NotFoundError);
        await expect(r.exercises.delete('nope')).rejects.toBeInstanceOf(NotFoundError);
        // archived exercises can still be edited
        expect((await r.exercises.update(a.id, { name: 'A2' })).archived).toBe(true);
      });

      it('list customOnly returns only user exercises', async () => {
        const r = await make(true);
        await r.exercises.create({ name: 'Mi ejercicio', muscleGroup: 'core' });
        const mine = await r.exercises.list({ customOnly: true });
        expect(mine.map((e) => e.name)).toEqual(['Mi ejercicio']);
        expect((await r.exercises.list({ customOnly: true, muscleGroup: 'chest' })).length).toBe(0);
        const all = await r.exercises.list();
        expect(all.length).toBeGreaterThan(40);
        expect(all.filter((e) => !e.isCustom).every((e) => e.updatedAt === e.createdAt)).toBe(true);
      });

      it('returned objects are copies', async () => {
        const r = await make();
        const e = await r.exercises.create({ name: 'A', muscleGroup: 'core' });
        e.name = 'mutated';
        e.secondaryMuscleGroups = ['back'];
        (await r.exercises.list())[0]!.name = 'mutated';
        (await r.exercises.getById(e.id))!.name = 'mutated';
        expect((await r.exercises.getById(e.id))?.name).toBe('A');
      });
    });

    // -----------------------------------------------------------------------
    describe('routines', () => {
      it('create starts inactive, unarchived and empty', async () => {
        const r = await make();
        const routine = await r.routines.create({ name: ' Push Pull ' });
        expect(routine).toMatchObject({
          name: 'Push Pull',
          isActive: false,
          archived: false,
          ownerId: LOCAL_USER_ID,
          createdBy: LOCAL_USER_ID,
        });
        const detail = await r.routines.getById(routine.id);
        expect(detail?.days).toEqual([]);
        expect(await r.routines.getById('nope')).toBeNull();
        await expect(r.routines.create({ name: '' })).rejects.toBeInstanceOf(ValidationError);
      });

      it('V2 weeks: a routine has one week, its days point to it, authorId is the owner', async () => {
        const r = await make();
        const routine = await r.routines.create({ name: 'R' });
        expect(routine.authorId).toBe(LOCAL_USER_ID);
        const day = await r.routines.addDay(routine.id, { name: 'D1' });
        const day2 = await r.routines.addDay(routine.id, { name: 'D2' });
        const weeksOf = async (routineId: string) =>
          ((await r.backup.snapshot()) as WeeksSnapshot).routineWeeks?.filter(
            (w) => w.routineId === routineId,
          ) ?? [];
        const [week, ...others] = await weeksOf(routine.id);
        expect(others).toEqual([]);
        expect(week).toMatchObject({ routineId: routine.id, order: 0 });
        expect(day.weekId).toBe(week?.id);
        expect(day2.weekId).toBe(week?.id);
        const detail = await r.routines.getById(routine.id);
        expect(detail?.authorId).toBe(LOCAL_USER_ID);
        expect(detail?.days.map((d) => d.weekId)).toEqual([week?.id, week?.id]);
        expect((await r.routines.getDay(day.id))?.weekId).toBe(week?.id);
        expect((await r.routines.list())[0]?.authorId).toBe(LOCAL_USER_ID);

        const copy = await r.routines.duplicate(routine.id);
        const [copyWeek, ...copyOthers] = await weeksOf(copy.id);
        expect(copyOthers).toEqual([]);
        expect(copyWeek?.id).not.toBe(week?.id);
        const copyDetail = await r.routines.getById(copy.id);
        expect(copyDetail?.authorId).toBe(LOCAL_USER_ID);
        expect(copyDetail?.days.map((d) => d.weekId)).toEqual([copyWeek?.id, copyWeek?.id]);

        await r.routines.delete(routine.id);
        expect(await weeksOf(routine.id)).toEqual([]);
        expect(await weeksOf(copy.id)).toHaveLength(1);
      });

      it('V2 weeks survive a backup round trip and restore completes a snapshot without them', async () => {
        const a = await make();
        const routine = await a.routines.create({ name: 'R' });
        await a.routines.addDay(routine.id, { name: 'D' });
        const snapshot = (await a.backup.snapshot()) as WeeksSnapshot;
        const b = await make();
        await b.backup.restore(snapshot);
        expect((await b.backup.snapshot()) as WeeksSnapshot).toEqual(snapshot);

        const old: WeeksSnapshot = { ...snapshot, routineWeeks: undefined };
        delete old.routineWeeks;
        old.routineDays = snapshot.routineDays.map((d) => ({ ...d, weekId: undefined }));
        await b.backup.restore(old);
        const restored = (await b.backup.snapshot()) as WeeksSnapshot;
        expect(restored.routineWeeks).toHaveLength(1);
        expect(restored.routineDays.map((d) => d.weekId)).toEqual([restored.routineWeeks?.[0]?.id]);
      });

      it('list: active first, then updatedAt desc; archived excluded unless asked', async () => {
        const r = await make();
        const a = await r.routines.create({ name: 'A' });
        const b = await r.routines.create({ name: 'B' });
        const c = await r.routines.create({ name: 'C' });
        expect((await r.routines.list()).map((x) => x.name)).toEqual(['C', 'B', 'A']);
        await r.routines.update(a.id, { name: 'A2' }); // A becomes most recently updated
        expect((await r.routines.list()).map((x) => x.name)).toEqual(['A2', 'C', 'B']);
        await r.routines.setActive(b.id);
        expect((await r.routines.list()).map((x) => x.name)).toEqual(['B', 'A2', 'C']);
        await r.routines.update(c.id, { archived: true });
        expect((await r.routines.list()).map((x) => x.name)).toEqual(['B', 'A2']);
        const all = await r.routines.list({ includeArchived: true });
        expect(all.map((x) => x.name)).toEqual(['B', 'C', 'A2']); // archiving C bumped updatedAt
      });

      it('list reports dayCount', async () => {
        const r = await make();
        const a = await r.routines.create({ name: 'A' });
        await r.routines.addDay(a.id, { name: 'D1' });
        await r.routines.addDay(a.id, { name: 'D2' });
        expect((await r.routines.list())[0]?.dayCount).toBe(2);
      });

      it('validates routine and day names (trim, non-empty, <= 40)', async () => {
        const r = await make();
        const forty = 'n'.repeat(40);
        const routine = await r.routines.create({ name: `  ${forty}  ` });
        expect(routine.name).toBe(forty);
        const tooLong = 'n'.repeat(41);
        await expect(r.routines.create({ name: tooLong })).rejects.toBeInstanceOf(ValidationError);
        await expect(r.routines.update(routine.id, { name: tooLong })).rejects.toBeInstanceOf(
          ValidationError,
        );
        await expect(r.routines.addDay(routine.id, { name: tooLong })).rejects.toBeInstanceOf(
          ValidationError,
        );
        const day = await r.routines.addDay(routine.id, { name: forty });
        await expect(r.routines.updateDay(day.id, { name: tooLong })).rejects.toBeInstanceOf(
          ValidationError,
        );
        await expect(r.routines.updateDay(day.id, { name: '   ' })).rejects.toBeInstanceOf(
          ValidationError,
        );
        expect((await r.routines.updateDay(day.id, { name: '  Pecho ' })).name).toBe('Pecho');
        expect((await r.routines.getById(routine.id))?.name).toBe(forty);
      });

      it('duplicate truncates a long name so "(copia)" still fits 40 characters', async () => {
        const r = await make();
        const long = await r.routines.create({ name: 'n'.repeat(40) });
        const copy = await r.routines.duplicate(long.id);
        expect(copy.name).toBe(`${'n'.repeat(32)} (copia)`);
        expect(copy.name.length).toBeLessThanOrEqual(40);
        const again = await r.routines.duplicate(copy.id);
        expect(again.name.length).toBeLessThanOrEqual(40);
        expect(again.name.endsWith(' (copia)')).toBe(true);
      });

      it('duplicate copies the plan without aliasing the original', async () => {
        const r = await make();
        const e = await r.exercises.create({ name: 'E', muscleGroup: 'core' });
        const src = await r.routines.create({ name: 'R' });
        const d = await r.routines.addDay(src.id, { name: 'D' });
        await r.routines.addPlannedExercises(d.id, [
          { exerciseId: e.id, repsMode: 'perSet', plannedSets: [{ reps: '5' }, { reps: '3' }] },
        ]);
        const copy = await r.routines.duplicate(src.id);
        const copied = (await r.routines.getById(copy.id))!.days[0]!.exercises[0]!;
        await r.routines.updatePlannedExercise(copied.id, {
          plannedSets: [{ reps: '12' }, { reps: '12' }],
          repsMode: 'same',
        });
        const original = (await r.routines.getById(src.id))!.days[0]!.exercises[0]!;
        expect(original.plannedSets.map((s) => s.reps)).toEqual(['5', '3']);
      });

      it('update changes name/archived and validates', async () => {
        const r = await make();
        const a = await r.routines.create({ name: 'A' });
        const updated = await r.routines.update(a.id, { name: 'B', archived: true });
        expect(updated).toMatchObject({ name: 'B', archived: true });
        expect(updated.updatedAt > a.updatedAt).toBe(true);
        await expect(r.routines.update(a.id, { name: '  ' })).rejects.toBeInstanceOf(
          ValidationError,
        );
        await expect(r.routines.update('nope', { name: 'x' })).rejects.toBeInstanceOf(
          NotFoundError,
        );
      });

      it('setActive is exclusive, can deactivate all, and unarchives', async () => {
        const r = await make();
        const a = await r.routines.create({ name: 'A' });
        const b = await r.routines.create({ name: 'B' });
        expect(await r.routines.getActive()).toBeNull();
        await r.routines.setActive(a.id);
        expect((await r.routines.getActive())?.id).toBe(a.id);
        await r.routines.setActive(b.id);
        expect((await r.routines.getActive())?.id).toBe(b.id);
        expect((await r.routines.getById(a.id))?.isActive).toBe(false);
        await r.routines.setActive(null);
        expect(await r.routines.getActive()).toBeNull();

        await r.routines.update(a.id, { archived: true });
        await r.routines.setActive(a.id);
        const detail = await r.routines.getById(a.id);
        expect(detail).toMatchObject({ isActive: true, archived: false });
        await expect(r.routines.setActive('nope')).rejects.toBeInstanceOf(NotFoundError);
      });

      it('archiving the active routine deactivates it', async () => {
        const r = await make();
        const a = await r.routines.create({ name: 'A' });
        await r.routines.setActive(a.id);
        await r.routines.update(a.id, { archived: true });
        expect(await r.routines.getActive()).toBeNull();
        expect(await r.routines.getById(a.id)).toMatchObject({ isActive: false, archived: true });
      });

      it('days are appended, renamed, reordered and deleted keeping order contiguous', async () => {
        const r = await make();
        const routine = await r.routines.create({ name: 'R' });
        const d1 = await r.routines.addDay(routine.id, { name: 'D1' });
        const d2 = await r.routines.addDay(routine.id, { name: 'D2' });
        const d3 = await r.routines.addDay(routine.id, { name: 'D3' });
        expect([d1.order, d2.order, d3.order]).toEqual([0, 1, 2]);
        expect(d1.routineId).toBe(routine.id);

        const renamed = await r.routines.updateDay(d2.id, { name: 'Piernas' });
        expect(renamed.name).toBe('Piernas');

        await r.routines.reorderDays(routine.id, [d3.id, d1.id, d2.id]);
        const days = (await r.routines.getById(routine.id))!.days;
        expect(days.map((d) => [d.name, d.order])).toEqual([
          ['D3', 0],
          ['D1', 1],
          ['Piernas', 2],
        ]);

        await r.routines.deleteDay(d1.id);
        const after = (await r.routines.getById(routine.id))!.days;
        expect(after.map((d) => [d.name, d.order])).toEqual([
          ['D3', 0],
          ['Piernas', 1],
        ]);
        expect(await r.routines.getDay(d1.id)).toBeNull();
      });

      it('day operations validate input', async () => {
        const r = await make();
        const routine = await r.routines.create({ name: 'R' });
        const d1 = await r.routines.addDay(routine.id, { name: 'D1' });
        const d2 = await r.routines.addDay(routine.id, { name: 'D2' });
        await expect(r.routines.addDay('nope', { name: 'x' })).rejects.toBeInstanceOf(
          NotFoundError,
        );
        await expect(r.routines.addDay(routine.id, { name: ' ' })).rejects.toBeInstanceOf(
          ValidationError,
        );
        await expect(r.routines.updateDay('nope', { name: 'x' })).rejects.toBeInstanceOf(
          NotFoundError,
        );
        await expect(r.routines.deleteDay('nope')).rejects.toBeInstanceOf(NotFoundError);
        await expect(r.routines.reorderDays('nope', [])).rejects.toBeInstanceOf(NotFoundError);
        await expect(r.routines.reorderDays(routine.id, [d1.id])).rejects.toBeInstanceOf(
          ValidationError,
        );
        await expect(r.routines.reorderDays(routine.id, [d1.id, d1.id])).rejects.toBeInstanceOf(
          ValidationError,
        );
        await expect(r.routines.reorderDays(routine.id, [d1.id, 'other'])).rejects.toBeInstanceOf(
          ValidationError,
        );
        // nothing changed by the failed attempts
        expect((await r.routines.getById(routine.id))!.days.map((d) => d.id)).toEqual([
          d1.id,
          d2.id,
        ]);
      });

      it('planned exercises: defaults, ordering, getDay detail', async () => {
        const r = await make();
        const e1 = await r.exercises.create({ name: 'E1', muscleGroup: 'core' });
        const e2 = await r.exercises.create({ name: 'E2', muscleGroup: 'core' });
        const routine = await r.routines.create({ name: 'R' });
        const day = await r.routines.addDay(routine.id, { name: 'D' });
        const created = await r.routines.addPlannedExercises(day.id, [
          { exerciseId: e1.id },
          {
            exerciseId: e2.id,
            plannedSets: [{ reps: '8 - 10' }, { reps: '8-10' }, { reps: '8-10' }],
            restSeconds: 90,
            notes: 'slow', // v7: ignored, planned notes are never stored
          },
        ]);
        expect(created[0]).toMatchObject({
          exerciseId: e1.id,
          repsMode: 'same',
          plannedSets: [{ reps: '10' }, { reps: '10' }, { reps: '10' }],
          order: 0,
        });
        expect(created[0]?.restSeconds).toBeUndefined();
        expect(created[1]).toMatchObject({
          repsMode: 'same',
          plannedSets: [{ reps: '8-10' }, { reps: '8-10' }, { reps: '8-10' }],
          restSeconds: 90,
          order: 1,
          dayId: day.id,
        });
        expect(created[1]?.notes).toBeUndefined();
        const more = await r.routines.addPlannedExercises(day.id, [{ exerciseId: e1.id }]);
        expect(more[0]?.order).toBe(2);
        expect(await r.routines.addPlannedExercises(day.id, [])).toEqual([]);

        const detail = await r.routines.getDay(day.id);
        expect(detail?.exercises.map((p) => p.order)).toEqual([0, 1, 2]);
        expect(detail?.exercises.map((p) => p.exerciseId)).toEqual([e1.id, e2.id, e1.id]);
      });

      it('addPlannedExercises is all-or-nothing and validates', async () => {
        const r = await make();
        const e1 = await r.exercises.create({ name: 'E1', muscleGroup: 'core' });
        const routine = await r.routines.create({ name: 'R' });
        const day = await r.routines.addDay(routine.id, { name: 'D' });
        await expect(
          r.routines.addPlannedExercises(day.id, [{ exerciseId: e1.id }, { exerciseId: 'nope' }]),
        ).rejects.toBeInstanceOf(NotFoundError);
        for (const bad of [
          { plannedSets: [] },
          { plannedSets: Array.from({ length: 21 }, () => ({ reps: '5' })) },
          { plannedSets: [{ reps: ' ' }] },
          { plannedSets: [{ reps: '5' }, { reps: '6' }] }, // "same" with different reps
          { repsMode: 'weird' as never },
          { restSeconds: 100 },
          { restSeconds: -15 },
          { restSeconds: 615 },
          { restSeconds: 7.5 },
        ]) {
          await expect(
            r.routines.addPlannedExercises(day.id, [{ exerciseId: e1.id, ...bad }]),
          ).rejects.toBeInstanceOf(ValidationError);
        }
        await expect(
          r.routines.addPlannedExercises('nope', [{ exerciseId: e1.id }]),
        ).rejects.toBeInstanceOf(NotFoundError);
        expect((await r.routines.getDay(day.id))?.exercises).toEqual([]);
      });

      it('planned notes are never stored: inputs and patches ignore them', async () => {
        const r = await make();
        const e = await r.exercises.create({ name: 'E', muscleGroup: 'core' });
        const routine = await r.routines.create({ name: 'R' });
        const day = await r.routines.addDay(routine.id, { name: 'D' });
        const [p] = await r.routines.addPlannedExercises(day.id, [
          { exerciseId: e.id, notes: 'cue' },
        ]);
        expect('notes' in p!).toBe(false);
        const patched = await r.routines.updatePlannedExercise(p!.id, {
          notes: 'otro',
          restSeconds: 30,
        });
        expect(patched.restSeconds).toBe(30);
        expect('notes' in patched).toBe(false);
        const stored = (await r.routines.getDay(day.id))!.exercises[0]!;
        expect('notes' in stored).toBe(false);
        expect((await r.exercises.getById(e.id))?.notes).toBeUndefined();
      });

      it('updatePlannedExercise applies patch semantics', async () => {
        const r = await make();
        const e1 = await r.exercises.create({ name: 'E1', muscleGroup: 'core' });
        const e2 = await r.exercises.create({ name: 'E2', muscleGroup: 'core' });
        const routine = await r.routines.create({ name: 'R' });
        const day = await r.routines.addDay(routine.id, { name: 'D' });
        const [p] = await r.routines.addPlannedExercises(day.id, [
          { exerciseId: e1.id, restSeconds: 60, notes: 'n' },
        ]);
        const four = [{ reps: '10' }, { reps: '10' }, { reps: '10' }, { reps: '10' }];
        const u1 = await r.routines.updatePlannedExercise(p!.id, {
          plannedSets: four,
          notes: null,
        });
        expect(u1).toMatchObject({ repsMode: 'same', plannedSets: four, restSeconds: 60 });
        expect(u1.notes).toBeUndefined();
        const u2 = await r.routines.updatePlannedExercise(p!.id, {
          exerciseId: e2.id,
          plannedSets: [
            { reps: 'amrap' },
            { reps: 'AMRAP' },
            { reps: ' amrap ' },
            { reps: 'AMRAP' },
          ],
          restSeconds: null,
        });
        expect(u2.exerciseId).toBe(e2.id);
        expect(u2.plannedSets.map((s) => s.reps)).toEqual(['AMRAP', 'AMRAP', 'AMRAP', 'AMRAP']);
        expect(u2.restSeconds).toBeUndefined();

        // switching to per-set keeps the sets and lets them differ
        const u3 = await r.routines.updatePlannedExercise(p!.id, {
          repsMode: 'perSet',
          plannedSets: [{ reps: '5' }, { reps: '3' }, { reps: '1' }],
          restSeconds: 0,
        });
        expect(u3).toMatchObject({ repsMode: 'perSet', restSeconds: 0 });
        expect(u3.plannedSets.map((s) => s.reps)).toEqual(['5', '3', '1']);
        // ...but going back to "same" with different reps is invalid and changes nothing
        await expect(
          r.routines.updatePlannedExercise(p!.id, { repsMode: 'same' }),
        ).rejects.toBeInstanceOf(ValidationError);
        expect((await r.routines.getDay(day.id))!.exercises[0]).toEqual(u3);

        for (const bad of [
          { plannedSets: [] },
          { plannedSets: [{ reps: '' }] },
          { restSeconds: 100 },
          { restSeconds: 601 },
        ]) {
          await expect(r.routines.updatePlannedExercise(p!.id, bad)).rejects.toBeInstanceOf(
            ValidationError,
          );
        }
        await expect(
          r.routines.updatePlannedExercise(p!.id, { exerciseId: 'nope' }),
        ).rejects.toBeInstanceOf(NotFoundError);
        await expect(
          r.routines.updatePlannedExercise('nope', { notes: 'x' }),
        ).rejects.toBeInstanceOf(NotFoundError);
      });

      it('deletePlannedExercise and reorderPlannedExercises keep order contiguous', async () => {
        const r = await make();
        const e = await r.exercises.create({ name: 'E', muscleGroup: 'core' });
        const routine = await r.routines.create({ name: 'R' });
        const day = await r.routines.addDay(routine.id, { name: 'D' });
        const [a, b, c] = await r.routines.addPlannedExercises(day.id, [
          { exerciseId: e.id, restSeconds: 15 },
          { exerciseId: e.id, restSeconds: 30 },
          { exerciseId: e.id, restSeconds: 45 },
        ]);
        await r.routines.reorderPlannedExercises(day.id, [c!.id, a!.id, b!.id]);
        let list = (await r.routines.getDay(day.id))!.exercises;
        expect(list.map((p) => [p.restSeconds, p.order])).toEqual([
          [45, 0],
          [15, 1],
          [30, 2],
        ]);
        await r.routines.deletePlannedExercise(a!.id);
        list = (await r.routines.getDay(day.id))!.exercises;
        expect(list.map((p) => [p.restSeconds, p.order])).toEqual([
          [45, 0],
          [30, 1],
        ]);

        await expect(r.routines.reorderPlannedExercises(day.id, [c!.id])).rejects.toBeInstanceOf(
          ValidationError,
        );
        await expect(
          r.routines.reorderPlannedExercises(day.id, [c!.id, c!.id]),
        ).rejects.toBeInstanceOf(ValidationError);
        await expect(r.routines.reorderPlannedExercises('nope', [])).rejects.toBeInstanceOf(
          NotFoundError,
        );
        await expect(r.routines.deletePlannedExercise('nope')).rejects.toBeInstanceOf(
          NotFoundError,
        );
      });

      it('mutating days or planned exercises bumps the routine updatedAt', async () => {
        const r = await make();
        const e = await r.exercises.create({ name: 'E', muscleGroup: 'core' });
        const a = await r.routines.create({ name: 'A' });
        await r.routines.create({ name: 'B' });
        const day = await r.routines.addDay(a.id, { name: 'D' });
        expect((await r.routines.list())[0]?.name).toBe('A');
        await r.routines.addPlannedExercises(day.id, [{ exerciseId: e.id }]);
        const detail = await r.routines.getById(a.id);
        expect(detail!.updatedAt > a.updatedAt).toBe(true);
      });

      it('duplicate makes an inactive deep copy named "(copia)"', async () => {
        const r = await make();
        const e = await r.exercises.create({ name: 'E', muscleGroup: 'core' });
        const src = await r.routines.create({ name: 'Rutina' });
        await r.routines.setActive(src.id);
        const d1 = await r.routines.addDay(src.id, { name: 'D1' });
        const d2 = await r.routines.addDay(src.id, { name: 'D2' });
        await r.routines.addPlannedExercises(d1.id, [
          {
            exerciseId: e.id,
            repsMode: 'perSet',
            plannedSets: [{ reps: '6' }, { reps: '4' }],
            restSeconds: 120,
            notes: 'x',
          },
          { exerciseId: e.id },
        ]);
        await r.routines.addPlannedExercises(d2.id, [{ exerciseId: e.id }]);

        const copy = await r.routines.duplicate(src.id);
        expect(copy.name).toBe('Rutina (copia)');
        expect(copy).toMatchObject({ isActive: false, archived: false });
        expect(copy.id).not.toBe(src.id);

        const original = (await r.routines.getById(src.id))!;
        const dup = (await r.routines.getById(copy.id))!;
        expect(original.isActive).toBe(true);
        expect(dup.days.map((d) => [d.name, d.order, d.exercises.length])).toEqual([
          ['D1', 0, 2],
          ['D2', 1, 1],
        ]);
        const strip = (x: typeof original) =>
          x.days.flatMap((d) =>
            d.exercises.map((p) => [
              p.exerciseId,
              p.order,
              p.repsMode,
              p.plannedSets,
              p.restSeconds,
              p.notes,
            ]),
          );
        expect(strip(dup)).toEqual(strip(original));
        const ids = new Set(original.days.flatMap((d) => [d.id, ...d.exercises.map((p) => p.id)]));
        for (const d of dup.days) {
          expect(ids.has(d.id)).toBe(false);
          expect(d.routineId).toBe(copy.id);
          for (const p of d.exercises) {
            expect(ids.has(p.id)).toBe(false);
            expect(p.dayId).toBe(d.id);
          }
        }
        // editing the copy leaves the original untouched
        await r.routines.deleteDay(dup.days[0]!.id);
        expect((await r.routines.getById(src.id))!.days).toHaveLength(2);
        await expect(r.routines.duplicate('nope')).rejects.toBeInstanceOf(NotFoundError);
      });

      it('delete removes the routine, its days and planned exercises but keeps workouts', async () => {
        const r = await make();
        const e = await r.exercises.create({ name: 'E', muscleGroup: 'core' });
        const routine = await r.routines.create({ name: 'R' });
        const day = await r.routines.addDay(routine.id, { name: 'D' });
        const [p] = await r.routines.addPlannedExercises(day.id, [{ exerciseId: e.id }]);
        const w = await r.workouts.create({
          ...workoutInput([e.id]),
          routineId: routine.id,
          dayId: day.id,
          name: 'D',
        });
        await r.workouts.update(w.id, { finishedAt: '2026-02-01T00:00:00.000Z' });

        await r.routines.delete(routine.id);
        expect(await r.routines.getById(routine.id)).toBeNull();
        expect(await r.routines.getDay(day.id)).toBeNull();
        const snapshot = await r.backup.snapshot();
        expect(snapshot.plannedExercises.some((x) => x.id === p!.id)).toBe(false);
        expect(snapshot.routineDays).toEqual([]);

        const kept = await r.workouts.getById(w.id);
        expect(kept).not.toBeNull();
        expect(kept?.name).toBe('D');
        expect(kept?.exercises).toHaveLength(1);
        expect(await r.routines.list({ includeArchived: true })).toEqual([]);
        await expect(r.routines.delete(routine.id)).rejects.toBeInstanceOf(NotFoundError);
      });

      it('deleting a day keeps past workouts', async () => {
        const r = await make();
        const e = await r.exercises.create({ name: 'E', muscleGroup: 'core' });
        const routine = await r.routines.create({ name: 'R' });
        const day = await r.routines.addDay(routine.id, { name: 'D' });
        const w = await r.workouts.create({
          ...workoutInput([e.id]),
          routineId: routine.id,
          dayId: day.id,
        });
        await r.routines.deleteDay(day.id);
        expect(await r.workouts.getById(w.id)).not.toBeNull();
      });

      it('returned planned exercises are copies (plannedSets included)', async () => {
        const r = await make();
        const e = await r.exercises.create({ name: 'E', muscleGroup: 'core' });
        const routine = await r.routines.create({ name: 'R' });
        const day = await r.routines.addDay(routine.id, { name: 'D' });
        const [p] = await r.routines.addPlannedExercises(day.id, [{ exerciseId: e.id }]);
        p!.plannedSets[0]!.reps = 'mutated';
        p!.plannedSets.pop();
        const fromDay = (await r.routines.getDay(day.id))!.exercises[0]!;
        expect(fromDay.plannedSets).toEqual([{ reps: '10' }, { reps: '10' }, { reps: '10' }]);
        fromDay.plannedSets[1]!.reps = 'mutated';
        const fromRoutine = (await r.routines.getById(routine.id))!.days[0]!.exercises[0]!;
        expect(fromRoutine.plannedSets[1]?.reps).toBe('10');
      });

      it('returned routine objects are copies', async () => {
        const r = await make();
        const routine = await r.routines.create({ name: 'A' });
        await r.routines.addDay(routine.id, { name: 'D' });
        const detail = (await r.routines.getById(routine.id))!;
        detail.name = 'mutated';
        detail.days[0]!.name = 'mutated';
        detail.days.push({
          id: 'x',
          routineId: 'x',
          name: 'x',
          order: 9,
          exercises: [],
          groups: [],
        });
        const again = (await r.routines.getById(routine.id))!;
        expect(again.name).toBe('A');
        expect(again.days.map((d) => d.name)).toEqual(['D']);
      });
    });

    // -----------------------------------------------------------------------
    describe('workouts', () => {
      const setup = async () => {
        const r = await make();
        const e1 = await r.exercises.create({ name: 'E1', muscleGroup: 'core' });
        const e2 = await r.exercises.create({ name: 'E2', muscleGroup: 'core' });
        return { r, e1, e2 };
      };

      it('create builds workout, exercises and sets', async () => {
        const { r, e1, e2 } = await setup();
        const routine = await r.routines.create({ name: 'R' });
        const day = await r.routines.addDay(routine.id, { name: 'Piernas' });
        const w = await r.workouts.create({
          routineId: routine.id,
          dayId: day.id,
          kind: 'routine',
          name: 'Piernas',
          startedAt: '2026-03-01T10:00:00.000Z',
          exercises: [
            {
              exerciseId: e1.id,
              plannedSets: 2,
              plannedReps: '8-10',
              plannedSetReps: ['10', '8'],
              restSeconds: 90,
              notes: 'tempo',
              sets: [{ weightKg: 50 }, { weightKg: 52.5, reps: 8 }],
            },
            {
              exerciseId: e2.id,
              plannedSets: 3,
              plannedReps: '12',
              plannedSetReps: ['12', '12', '12'],
              sets: [],
            },
          ],
        });
        expect(w).toMatchObject({
          routineId: routine.id,
          dayId: day.id,
          kind: 'routine',
          name: 'Piernas',
          startedAt: '2026-03-01T10:00:00.000Z',
          ownerId: LOCAL_USER_ID,
          createdBy: LOCAL_USER_ID,
        });
        expect(w.finishedAt).toBeUndefined();
        expect(w.exercises.map((x) => [x.exerciseId, x.order, x.skipped])).toEqual([
          [e1.id, 0, false],
          [e2.id, 1, false],
        ]);
        expect(w.exercises[0]).toMatchObject({
          plannedSets: 2,
          plannedReps: '8-10',
          restSeconds: 90,
          notes: 'tempo',
          plannedSetReps: ['10', '8'],
        });
        expect(w.exercises[1]!.plannedSetReps).toEqual(['12', '12', '12']);
        const sets = w.exercises[0]!.sets;
        expect(sets.map((s) => [s.setIndex, s.weightKg, s.reps, s.completed])).toEqual([
          [0, 50, undefined, false],
          [1, 52.5, 8, false],
        ]);
        expect(w.exercises[1]!.sets).toEqual([]);
        expect(await r.workouts.getById(w.id)).toEqual(w);
        expect(await r.workouts.getById('nope')).toBeNull();
      });

      it('plannedSetReps is a snapshot: later plan changes do not alter the workout', async () => {
        const { r, e1 } = await setup();
        const routine = await r.routines.create({ name: 'R' });
        const day = await r.routines.addDay(routine.id, { name: 'D' });
        const [p] = await r.routines.addPlannedExercises(day.id, [
          {
            exerciseId: e1.id,
            repsMode: 'perSet',
            plannedSets: [{ reps: '5' }, { reps: 'AMRAP' }],
          },
        ]);
        const w = await r.workouts.create({
          kind: 'routine',
          name: 'D',
          exercises: [
            {
              exerciseId: e1.id,
              plannedSets: 2,
              plannedReps: '5 · AMRAP',
              plannedSetReps: p!.plannedSets.map((s) => s.reps),
              sets: [{}, {}],
            },
          ],
        });
        await r.routines.updatePlannedExercise(p!.id, {
          repsMode: 'same',
          plannedSets: [{ reps: '12' }],
        });
        const again = await r.workouts.getById(w.id);
        expect(again?.exercises[0]?.plannedSetReps).toEqual(['5', 'AMRAP']);
        again!.exercises[0]!.plannedSetReps.push('mutated');
        expect((await r.workouts.getById(w.id))?.exercises[0]?.plannedSetReps).toEqual([
          '5',
          'AMRAP',
        ]);
        const history = await r.workouts.getExerciseHistory(e1.id, { includeInProgress: true });
        expect(history[0]?.workoutExercise.plannedSetReps).toEqual(['5', 'AMRAP']);
      });

      it('create rejects a malformed plannedSetReps', async () => {
        const { r, e1 } = await setup();
        await expect(
          r.workouts.create({
            kind: 'routine',
            name: 'D',
            exercises: [
              {
                exerciseId: e1.id,
                plannedSets: 1,
                plannedReps: '5',
                plannedSetReps: [5 as never],
                sets: [],
              },
            ],
          }),
        ).rejects.toBeInstanceOf(ValidationError);
        expect(await r.workouts.getInProgress()).toBeNull();
      });

      it('create defaults startedAt to now and rejects unknown references', async () => {
        const { r, e1 } = await setup();
        const w = await r.workouts.create(workoutInput([e1.id]));
        expect(new Date(w.startedAt).toISOString()).toBe(w.startedAt);
        await expect(r.workouts.create(workoutInput(['nope']))).rejects.toBeInstanceOf(
          NotFoundError,
        );
        await expect(
          r.workouts.create({ ...workoutInput([e1.id]), routineId: 'nope' }),
        ).rejects.toBeInstanceOf(NotFoundError);
        await expect(
          r.workouts.create({ ...workoutInput([e1.id]), dayId: 'nope' }),
        ).rejects.toBeInstanceOf(NotFoundError);
        // failed creates leave nothing behind
        expect((await r.backup.snapshot()).workouts).toHaveLength(1);
      });

      it('create can work without a routine (free workout)', async () => {
        const { r, e1 } = await setup();
        const w = await r.workouts.create({
          ...workoutInput([e1.id]),
          kind: 'routine',
          name: 'Libre',
        });
        expect(w.routineId).toBeUndefined();
        expect(w.dayId).toBeUndefined();
        expect(w.name).toBe('Libre');
      });

      it('getInProgress returns the most recent unfinished workout', async () => {
        const { r, e1 } = await setup();
        expect(await r.workouts.getInProgress()).toBeNull();
        const old = await r.workouts.create({
          ...workoutInput([e1.id]),
          startedAt: '2026-01-01T00:00:00.000Z',
        });
        const recent = await r.workouts.create({
          ...workoutInput([e1.id]),
          startedAt: '2026-01-02T00:00:00.000Z',
        });
        expect((await r.workouts.getInProgress())?.id).toBe(recent.id);
        await r.workouts.update(recent.id, { finishedAt: '2026-01-02T01:00:00.000Z' });
        expect((await r.workouts.getInProgress())?.id).toBe(old.id);
        await r.workouts.update(old.id, { finishedAt: '2026-01-01T01:00:00.000Z' });
        expect(await r.workouts.getInProgress()).toBeNull();
      });

      it('update sets finishedAt/notes, and null clears them', async () => {
        const { r, e1 } = await setup();
        const w = await r.workouts.create(workoutInput([e1.id]));
        const u1 = await r.workouts.update(w.id, {
          finishedAt: '2026-05-01T00:00:00.000Z',
          notes: 'good',
        });
        expect(u1).toMatchObject({ finishedAt: '2026-05-01T00:00:00.000Z', notes: 'good' });
        const u2 = await r.workouts.update(w.id, { notes: null });
        expect(u2.notes).toBeUndefined();
        expect(u2.finishedAt).toBe('2026-05-01T00:00:00.000Z');
        const u3 = await r.workouts.update(w.id, { finishedAt: null });
        expect(u3.finishedAt).toBeUndefined();
        await expect(r.workouts.update('nope', { notes: 'x' })).rejects.toBeInstanceOf(
          NotFoundError,
        );
      });

      it('listFinished: finished only, most recent first, with limit/offset/since', async () => {
        const { r, e1 } = await setup();
        const dates = ['2026-01-01', '2026-01-03', '2026-01-02', '2026-01-04'];
        const ids: string[] = [];
        for (const d of dates) {
          const w = await r.workouts.create({
            ...workoutInput([e1.id]),
            startedAt: `${d}T10:00:00.000Z`,
          });
          ids.push(w.id);
        }
        await r.workouts.update(ids[0]!, { finishedAt: '2026-01-01T11:00:00.000Z' });
        await r.workouts.update(ids[1]!, { finishedAt: '2026-01-03T11:00:00.000Z' });
        await r.workouts.update(ids[2]!, { finishedAt: '2026-01-02T11:00:00.000Z' });
        // ids[3] stays in progress
        const all = await r.workouts.listFinished();
        expect(all.map((w) => w.id)).toEqual([ids[1], ids[2], ids[0]]);
        expect((await r.workouts.listFinished({ limit: 2 })).map((w) => w.id)).toEqual([
          ids[1],
          ids[2],
        ]);
        expect((await r.workouts.listFinished({ limit: 1, offset: 1 })).map((w) => w.id)).toEqual([
          ids[2],
        ]);
        expect((await r.workouts.listFinished({ offset: 2 })).map((w) => w.id)).toEqual([ids[0]]);
        expect(
          (await r.workouts.listFinished({ since: '2026-01-02T00:00:00.000Z' })).map((w) => w.id),
        ).toEqual([ids[1], ids[2]]);
      });

      it('getLastFinishedForRoutine returns the latest finished by startedAt', async () => {
        const { r, e1 } = await setup();
        const routine = await r.routines.create({ name: 'R' });
        const other = await r.routines.create({ name: 'O' });
        expect(await r.workouts.getLastFinishedForRoutine(routine.id)).toBeNull();
        const mk = async (routineId: string, startedAt: string, finish: boolean) => {
          const w = await r.workouts.create({ ...workoutInput([e1.id]), routineId, startedAt });
          if (finish) await r.workouts.update(w.id, { finishedAt: startedAt });
          return w;
        };
        await mk(routine.id, '2026-01-01T00:00:00.000Z', true);
        const latest = await mk(routine.id, '2026-01-05T00:00:00.000Z', true);
        await mk(routine.id, '2026-01-09T00:00:00.000Z', false);
        await mk(other.id, '2026-01-10T00:00:00.000Z', true);
        expect((await r.workouts.getLastFinishedForRoutine(routine.id))?.id).toBe(latest.id);
      });

      it('discard removes an in-progress workout with its exercises and sets, for real', async () => {
        const { r, e1 } = await setup();
        const w = await r.workouts.create({
          ...workoutInput([e1.id]),
          exercises: [
            {
              exerciseId: e1.id,
              plannedSets: 1,
              plannedReps: '5',
              plannedSetReps: ['5'],
              sets: [{ weightKg: 10 }],
            },
          ],
        });
        await r.workouts.discard(w.id);
        expect(await r.workouts.getById(w.id)).toBeNull();
        expect(await r.workouts.getInProgress()).toBeNull();
        const snap = await r.backup.snapshot();
        expect(snap.workouts).toEqual([]);
        expect(snap.workoutExercises).toEqual([]);
        expect(snap.workoutSets).toEqual([]);
        await expect(r.workouts.discard(w.id)).rejects.toBeInstanceOf(NotFoundError);
      });

      it('discard rejects a finished workout; softDelete rejects one in progress', async () => {
        const { r, e1 } = await setup();
        const open = await r.workouts.create(workoutInput([e1.id]));
        await expect(r.workouts.softDelete(open.id)).rejects.toBeInstanceOf(ValidationError);
        expect(await r.workouts.getById(open.id)).not.toBeNull();
        await r.workouts.update(open.id, { finishedAt: '2026-02-01T00:00:00.000Z' });
        await expect(r.workouts.discard(open.id)).rejects.toBeInstanceOf(ValidationError);
        expect(await r.workouts.getById(open.id)).not.toBeNull();
      });

      describe('soft delete', () => {
        const finishedWorkout = async (
          r: Repositories,
          exerciseId: string,
          startedAt: string,
          routineId?: string,
        ) => {
          const w = await r.workouts.create({
            ...workoutInput([exerciseId]),
            ...(routineId ? { routineId } : {}),
            startedAt,
            exercises: [
              {
                exerciseId,
                plannedSets: 1,
                plannedReps: '5',
                plannedSetReps: ['5'],
                sets: [{ weightKg: 10, reps: 5 }],
              },
            ],
          });
          await r.workouts.update(w.id, { finishedAt: startedAt });
          return w;
        };

        it('hides the workout from every read and keeps the tombstone', async () => {
          const { r, e1 } = await setup();
          const routine = await r.routines.create({ name: 'R' });
          const keep = await finishedWorkout(r, e1.id, '2026-02-01T00:00:00.000Z', routine.id);
          const gone = await finishedWorkout(r, e1.id, '2026-02-02T00:00:00.000Z', routine.id);
          expect((await r.workouts.getLastFinishedForRoutine(routine.id))?.id).toBe(gone.id);

          await r.workouts.softDelete(gone.id);

          expect(await r.workouts.getById(gone.id)).toBeNull();
          expect((await r.workouts.listFinished()).map((w) => w.id)).toEqual([keep.id]);
          expect(
            (await r.workouts.listFinished({ since: '2026-01-01T00:00:00.000Z' })).length,
          ).toBe(1);
          expect((await r.workouts.getLastFinishedForRoutine(routine.id))?.id).toBe(keep.id);
          expect((await r.workouts.getExerciseHistory(e1.id)).map((h) => h.workout.id)).toEqual([
            keep.id,
          ]);
          // The tombstone is physically there, with its exercises and sets (V2 sync).
          const snap = await r.backup.snapshot();
          expect(snap.workouts.find((w) => w.id === gone.id)?.deletedAt).toBeDefined();
          expect(snap.workoutExercises.filter((e) => e.workoutId === gone.id)).toHaveLength(1);
          expect(snap.workoutSets).toHaveLength(2);
        });

        it('mutations on a deleted workout are NotFound; deleting twice too', async () => {
          const { r, e1 } = await setup();
          const w = await finishedWorkout(r, e1.id, '2026-02-01T00:00:00.000Z');
          await r.workouts.softDelete(w.id);
          await expect(r.workouts.update(w.id, { notes: 'x' })).rejects.toBeInstanceOf(
            NotFoundError,
          );
          await expect(r.workouts.softDelete(w.id)).rejects.toBeInstanceOf(NotFoundError);
          await expect(r.workouts.discard(w.id)).rejects.toBeInstanceOf(NotFoundError);
        });

        it('restore brings it back exactly as it was', async () => {
          const { r, e1 } = await setup();
          const w = await finishedWorkout(r, e1.id, '2026-02-01T00:00:00.000Z');
          const before = (await r.workouts.getById(w.id))!;
          await r.workouts.softDelete(w.id);
          await r.workouts.restore(w.id);
          expect(await r.workouts.getById(w.id)).toEqual(before);
          expect((await r.workouts.listFinished()).map((x) => x.id)).toEqual([w.id]);
          expect('deletedAt' in (await r.workouts.getById(w.id))!).toBe(false);
          await r.workouts.restore(w.id); // idempotent
          await expect(r.workouts.restore('nope')).rejects.toBeInstanceOf(NotFoundError);
        });
      });

      it('create defaults: kind, name, planSnapshot, origin and source', async () => {
        const { r, e1, e2 } = await setup();
        const free = await r.workouts.create({
          kind: 'free',
          name: 'Entreno libre',
          exercises: [],
        });
        expect(free).toMatchObject({ kind: 'free', name: 'Entreno libre', exercises: [] });
        expect('planSnapshot' in free).toBe(false);
        expect('deletedAt' in free).toBe(false);
        await r.workouts.discard(free.id);

        const routine = await r.routines.create({ name: 'R' });
        const day = await r.routines.addDay(routine.id, { name: 'D' });
        const [p] = await r.routines.addPlannedExercises(day.id, [{ exerciseId: e1.id }]);
        const planSnapshot = [{ plannedExerciseId: p!.id, exerciseId: e1.id, order: 0, sets: 3 }];
        const w = await r.workouts.create({
          kind: 'routine',
          routineId: routine.id,
          dayId: day.id,
          name: 'D',
          planSnapshot,
          exercises: [
            {
              exerciseId: e1.id,
              plannedExerciseId: p!.id,
              plannedSets: 1,
              plannedReps: '5',
              plannedSetReps: ['5'],
              sets: [{}],
            },
            {
              exerciseId: e2.id,
              origin: 'added',
              plannedSets: 1,
              plannedReps: '5',
              plannedSetReps: ['5'],
              sets: [{}],
            },
          ],
        });
        const read = (await r.workouts.getById(w.id))!;
        expect(read.planSnapshot).toEqual(planSnapshot);
        expect(read.exercises[0]).toMatchObject({ origin: 'planned', plannedExerciseId: p!.id });
        expect(read.exercises[1]).toMatchObject({ origin: 'added' });
        expect('plannedExerciseId' in read.exercises[1]!).toBe(false);
        expect(read.exercises.flatMap((e) => e.sets.map((s) => s.source))).toEqual([
          'planned',
          'planned',
        ]);
      });

      it('update validates and trims the name, and stores planChangeDecision', async () => {
        const { r, e1 } = await setup();
        const w = await r.workouts.create(workoutInput([e1.id]));
        expect((await r.workouts.update(w.id, { name: '  Mi entreno  ' })).name).toBe('Mi entreno');
        await expect(r.workouts.update(w.id, { name: '   ' })).rejects.toBeInstanceOf(
          ValidationError,
        );
        await expect(
          r.workouts.update(w.id, { name: 'x'.repeat(WORKOUT_NAME_MAX_LENGTH + 1) }),
        ).rejects.toBeInstanceOf(ValidationError);
        expect(
          (await r.workouts.update(w.id, { name: 'x'.repeat(WORKOUT_NAME_MAX_LENGTH) })).name,
        ).toHaveLength(WORKOUT_NAME_MAX_LENGTH);
        expect((await r.workouts.getById(w.id))!.name).toHaveLength(WORKOUT_NAME_MAX_LENGTH);
        expect(
          (await r.workouts.update(w.id, { planChangeDecision: 'kept' })).planChangeDecision,
        ).toBe('kept');
        expect((await r.workouts.getById(w.id))!.planChangeDecision).toBe('kept');
        const cleared = await r.workouts.update(w.id, { planChangeDecision: null });
        expect('planChangeDecision' in cleared).toBe(false);
      });

      describe('workout exercises', () => {
        const added = (exerciseId: string, extra: Partial<NewWorkoutExerciseInput> = {}) => ({
          exerciseId,
          plannedSets: 3,
          plannedReps: '10',
          plannedSetReps: ['10', '10', '10'],
          sets: [{ weightKg: 20 }, { weightKg: 20 }, { weightKg: 20 }],
          ...extra,
        });
        const threeExercises = async () => {
          const { r, e1, e2 } = await setup();
          const e3 = await r.exercises.create({ name: 'E3', muscleGroup: 'core' });
          const w = await r.workouts.create(workoutInput([e1.id, e2.id, e3.id]));
          return { r, e1, e2, e3, w };
        };
        const order = async (r: Repositories, id: string) =>
          (await r.workouts.getById(id))!.exercises.map((e) => [e.exerciseId, e.order]);

        it('addWorkoutExercises inserts after afterOrder, renumbers and marks them "added"', async () => {
          const { r, e1, e2, e3, w } = await threeExercises();
          const x = await r.exercises.create({ name: 'X', muscleGroup: 'core' });
          const y = await r.exercises.create({ name: 'Y', muscleGroup: 'core' });
          const created = await r.workouts.addWorkoutExercises(
            w.id,
            [added(x.id), added(y.id, { origin: 'planned' })],
            { afterOrder: 0 },
          );
          expect(created.map((c) => [c.exerciseId, c.order, c.origin])).toEqual([
            [x.id, 1, 'added'],
            [y.id, 2, 'added'],
          ]);
          expect(created[0]!.sets.map((s) => [s.setIndex, s.source, s.weightKg])).toEqual([
            [0, 'planned', 20],
            [1, 'planned', 20],
            [2, 'planned', 20],
          ]);
          expect(await order(r, w.id)).toEqual([
            [e1.id, 0],
            [x.id, 1],
            [y.id, 2],
            [e2.id, 3],
            [e3.id, 4],
          ]);
        });

        it('addWorkoutExercises appends without afterOrder and clamps a far afterOrder', async () => {
          const { r, e1, e2, e3, w } = await threeExercises();
          const x = await r.exercises.create({ name: 'X', muscleGroup: 'core' });
          const y = await r.exercises.create({ name: 'Y', muscleGroup: 'core' });
          await r.workouts.addWorkoutExercises(w.id, [added(x.id)]);
          await r.workouts.addWorkoutExercises(w.id, [added(y.id)], { afterOrder: 99 });
          expect((await order(r, w.id)).map(([id]) => id)).toEqual([
            e1.id,
            e2.id,
            e3.id,
            x.id,
            y.id,
          ]);
          const free = await r.workouts.create({ kind: 'free', name: 'L', exercises: [] });
          const [first] = await r.workouts.addWorkoutExercises(free.id, [added(x.id)]);
          expect(first).toMatchObject({ order: 0, origin: 'added' });
        });

        it('addWorkoutExercises validates and rejects unknown ids without writing', async () => {
          const { r, e1, w } = await threeExercises();
          await expect(
            r.workouts.addWorkoutExercises(w.id, [added(e1.id), added('nope')]),
          ).rejects.toBeInstanceOf(NotFoundError);
          await expect(
            r.workouts.addWorkoutExercises('nope', [added(e1.id)]),
          ).rejects.toBeInstanceOf(NotFoundError);
          expect((await r.workouts.getById(w.id))!.exercises).toHaveLength(3);
        });

        it('removeWorkoutExercise deletes it with its sets and renumbers', async () => {
          const { r, e1, e3, w } = await threeExercises();
          const x = await r.exercises.create({ name: 'X', muscleGroup: 'core' });
          const [mid] = await r.workouts.addWorkoutExercises(w.id, [added(x.id)], {
            afterOrder: 0,
          });
          await r.workouts.removeWorkoutExercise(w.exercises[1]!.id);
          expect((await order(r, w.id)).map(([id, o]) => [id, o])).toEqual([
            [e1.id, 0],
            [x.id, 1],
            [e3.id, 2],
          ]);
          await r.workouts.removeWorkoutExercise(mid!.id);
          expect((await r.backup.snapshot()).workoutSets).toEqual([]);
          expect((await order(r, w.id)).map(([, o]) => o)).toEqual([0, 1]);
          await expect(r.workouts.removeWorkoutExercise('nope')).rejects.toBeInstanceOf(
            NotFoundError,
          );
        });

        it('reorderWorkoutExercises needs the exact id set', async () => {
          const { r, e1, e2, e3, w } = await threeExercises();
          const [a, b, c] = w.exercises.map((e) => e.id) as [string, string, string];
          await r.workouts.reorderWorkoutExercises(w.id, [c, a, b]);
          expect(await order(r, w.id)).toEqual([
            [e3.id, 0],
            [e1.id, 1],
            [e2.id, 2],
          ]);
          for (const bad of [
            [a, b],
            [a, b, b],
            [a, b, c, c],
            [a, b, 'nope'],
          ]) {
            await expect(r.workouts.reorderWorkoutExercises(w.id, bad)).rejects.toBeInstanceOf(
              ValidationError,
            );
          }
          await expect(r.workouts.reorderWorkoutExercises('nope', [])).rejects.toBeInstanceOf(
            NotFoundError,
          );
          expect((await order(r, w.id)).map(([id]) => id)).toEqual([e3.id, e1.id, e2.id]);
        });

        it('addSet creates a set with source "added"', async () => {
          const { r, e1 } = await setup();
          const w = await r.workouts.create({
            ...workoutInput([e1.id]),
            exercises: [added(e1.id, { sets: [{ weightKg: 5 }] })],
          });
          const set = await r.workouts.addSet(w.exercises[0]!.id);
          expect(set).toMatchObject({ setIndex: 1, source: 'added', weightKg: 5 });
          expect((await r.workouts.getById(w.id))!.exercises[0]!.sets.map((s) => s.source)).toEqual(
            ['planned', 'added'],
          );
        });
      });

      it('updateWorkoutExercise toggles skipped', async () => {
        const { r, e1 } = await setup();
        const w = await r.workouts.create(workoutInput([e1.id]));
        const we = w.exercises[0]!;
        expect((await r.workouts.updateWorkoutExercise(we.id, { skipped: true })).skipped).toBe(
          true,
        );
        expect((await r.workouts.getById(w.id))!.exercises[0]!.skipped).toBe(true);
        expect((await r.workouts.updateWorkoutExercise(we.id, {})).skipped).toBe(true);
        expect((await r.workouts.updateWorkoutExercise(we.id, { skipped: false })).skipped).toBe(
          false,
        );
        await expect(
          r.workouts.updateWorkoutExercise('nope', { skipped: true }),
        ).rejects.toBeInstanceOf(NotFoundError);
      });

      it("updateWorkoutExercise sets, trims and clears today's note, also when finished", async () => {
        const { r, e1, e2 } = await setup();
        const w = await r.workouts.create(workoutInput([e1.id, e2.id]));
        const [a, b] = w.exercises;
        expect(a!.note).toBeUndefined();
        const set = await r.workouts.updateWorkoutExercise(a!.id, { note: '  subí 2,5 kg  ' });
        expect(set.note).toBe('subí 2,5 kg');
        const read = (await r.workouts.getById(w.id))!.exercises;
        expect(read[0]?.note).toBe('subí 2,5 kg');
        expect(read[1]?.note).toBeUndefined(); // one per exercise
        // another patch does not touch the note
        expect((await r.workouts.updateWorkoutExercise(a!.id, { skipped: true })).note).toBe(
          'subí 2,5 kg',
        );
        await r.workouts.update(w.id, { finishedAt: '2026-05-01T00:00:00.000Z' });
        expect((await r.workouts.updateWorkoutExercise(b!.id, { note: 'cerrado' })).note).toBe(
          'cerrado',
        );
        expect((await r.workouts.updateWorkoutExercise(a!.id, { note: '' })).note).toBeUndefined();
        expect(
          (await r.workouts.updateWorkoutExercise(b!.id, { note: null })).note,
        ).toBeUndefined();
        const cleared = (await r.workouts.getById(w.id))!.exercises;
        expect('note' in cleared[0]!).toBe(false);
        expect('note' in cleared[1]!).toBe(false);
      });

      it('updateWorkoutExercise validates the note length (<= TODAY_NOTE_MAX_LENGTH)', async () => {
        const { r, e1 } = await setup();
        const w = await r.workouts.create(workoutInput([e1.id]));
        const we = w.exercises[0]!;
        const max = 'a'.repeat(TODAY_NOTE_MAX_LENGTH);
        expect((await r.workouts.updateWorkoutExercise(we.id, { note: max })).note).toBe(max);
        await expect(
          r.workouts.updateWorkoutExercise(we.id, { note: `${max}a`, skipped: true }),
        ).rejects.toBeInstanceOf(ValidationError);
        const after = (await r.workouts.getById(w.id))!.exercises[0]!;
        expect(after.note).toBe(max);
        expect(after.skipped).toBe(false); // all or nothing
      });

      it('addSet appends and copies weightKg (not reps) from the last set', async () => {
        const { r, e1 } = await setup();
        const w = await r.workouts.create({
          ...workoutInput([e1.id]),
          exercises: [
            {
              exerciseId: e1.id,
              plannedSets: 2,
              plannedReps: '5',
              plannedSetReps: ['5'],
              sets: [
                { weightKg: 40, reps: 5 },
                { weightKg: 45, reps: 4 },
              ],
            },
            {
              exerciseId: e1.id,
              plannedSets: 1,
              plannedReps: '5',
              plannedSetReps: ['5'],
              sets: [],
            },
          ],
        });
        const [withSets, empty] = w.exercises;
        const s = await r.workouts.addSet(withSets!.id);
        expect(s).toMatchObject({ setIndex: 2, weightKg: 45, completed: false });
        expect(s.reps).toBeUndefined();
        expect(s.workoutExerciseId).toBe(withSets!.id);

        const first = await r.workouts.addSet(empty!.id);
        expect(first.setIndex).toBe(0);
        expect(first.weightKg).toBeUndefined();

        const second = await r.workouts.addSet(empty!.id);
        expect(second.setIndex).toBe(1);
        await expect(r.workouts.addSet('nope')).rejects.toBeInstanceOf(NotFoundError);
      });

      it('addSet copies the weight of the last set even when it was edited', async () => {
        const { r, e1 } = await setup();
        const w = await r.workouts.create({
          ...workoutInput([e1.id]),
          exercises: [
            {
              exerciseId: e1.id,
              plannedSets: 1,
              plannedReps: '5',
              plannedSetReps: ['5'],
              sets: [{ weightKg: 40 }],
            },
          ],
        });
        const we = w.exercises[0]!;
        await r.workouts.updateSet(we.sets[0]!.id, { weightKg: 60 });
        expect((await r.workouts.addSet(we.id)).weightKg).toBe(60);
      });

      it('removeSet re-indexes the remaining sets', async () => {
        const { r, e1 } = await setup();
        const w = await r.workouts.create({
          ...workoutInput([e1.id]),
          exercises: [
            {
              exerciseId: e1.id,
              plannedSets: 3,
              plannedReps: '5',
              plannedSetReps: ['5'],
              sets: [{ weightKg: 10 }, { weightKg: 20 }, { weightKg: 30 }],
            },
          ],
        });
        const sets = w.exercises[0]!.sets;
        await r.workouts.removeSet(sets[0]!.id);
        const after = (await r.workouts.getById(w.id))!.exercises[0]!.sets;
        expect(after.map((s) => [s.setIndex, s.weightKg])).toEqual([
          [0, 20],
          [1, 30],
        ]);
        await expect(r.workouts.removeSet(sets[0]!.id)).rejects.toBeInstanceOf(NotFoundError);
      });

      it('updateSet applies patch semantics and validates', async () => {
        const { r, e1 } = await setup();
        const w = await r.workouts.create({
          ...workoutInput([e1.id]),
          exercises: [
            {
              exerciseId: e1.id,
              plannedSets: 1,
              plannedReps: '5',
              plannedSetReps: ['5'],
              sets: [{ weightKg: 40, reps: 5 }],
            },
          ],
        });
        const id = w.exercises[0]!.sets[0]!.id;
        const done = await r.workouts.updateSet(id, {
          completed: true,
          completedAt: '2026-01-01T10:05:00.000Z',
          reps: 6,
        });
        expect(done).toMatchObject({
          weightKg: 40,
          reps: 6,
          completed: true,
          completedAt: '2026-01-01T10:05:00.000Z',
        });
        const cleared = await r.workouts.updateSet(id, {
          weightKg: null,
          reps: null,
          completed: false,
          completedAt: null,
        });
        expect(cleared.weightKg).toBeUndefined();
        expect(cleared.reps).toBeUndefined();
        expect(cleared.completedAt).toBeUndefined();
        expect(cleared.completed).toBe(false);
        expect((await r.workouts.updateSet(id, {})).completed).toBe(false);

        await expect(r.workouts.updateSet(id, { weightKg: -1 })).rejects.toBeInstanceOf(
          ValidationError,
        );
        await expect(r.workouts.updateSet(id, { reps: 1.5 })).rejects.toBeInstanceOf(
          ValidationError,
        );
        await expect(r.workouts.updateSet('nope', { reps: 1 })).rejects.toBeInstanceOf(
          NotFoundError,
        );
      });

      it('getExerciseHistory: finished only, newest first, with options', async () => {
        const { r, e1, e2 } = await setup();
        const mk = async (startedAt: string, exerciseId: string, finish: boolean) => {
          const w = await r.workouts.create({
            ...workoutInput([exerciseId]),
            startedAt,
            exercises: [
              {
                exerciseId,
                plannedSets: 1,
                plannedReps: '5',
                plannedSetReps: ['5'],
                sets: [{ weightKg: 10, reps: 5 }, { weightKg: 20 }],
              },
            ],
          });
          if (finish) await r.workouts.update(w.id, { finishedAt: startedAt });
          return w;
        };
        const w1 = await mk('2026-01-01T00:00:00.000Z', e1.id, true);
        const w2 = await mk('2026-01-03T00:00:00.000Z', e1.id, true);
        await mk('2026-01-02T00:00:00.000Z', e2.id, true);
        const open = await mk('2026-01-04T00:00:00.000Z', e1.id, false);

        const hist = await r.workouts.getExerciseHistory(e1.id);
        expect(hist.map((h) => h.workout.id)).toEqual([w2.id, w1.id]);
        expect(hist[0]?.workoutExercise.exerciseId).toBe(e1.id);
        expect(hist[0]?.sets.map((s) => s.setIndex)).toEqual([0, 1]);

        expect(
          (await r.workouts.getExerciseHistory(e1.id, { limit: 1 })).map((h) => h.workout.id),
        ).toEqual([w2.id]);
        expect(
          (await r.workouts.getExerciseHistory(e1.id, { excludeWorkoutId: w2.id })).map(
            (h) => h.workout.id,
          ),
        ).toEqual([w1.id]);
        expect(
          (await r.workouts.getExerciseHistory(e1.id, { includeInProgress: true })).map(
            (h) => h.workout.id,
          ),
        ).toEqual([open.id, w2.id, w1.id]);
        expect(
          (
            await r.workouts.getExerciseHistory(e1.id, {
              includeInProgress: true,
              excludeWorkoutId: open.id,
              limit: 1,
            })
          ).map((h) => h.workout.id),
        ).toEqual([w2.id]);
        expect(await r.workouts.getExerciseHistory('nope')).toEqual([]);
      });

      it('returned workouts are copies', async () => {
        const { r, e1 } = await setup();
        const w = await r.workouts.create({
          ...workoutInput([e1.id]),
          exercises: [
            {
              exerciseId: e1.id,
              plannedSets: 1,
              plannedReps: '5',
              plannedSetReps: ['5'],
              sets: [{ weightKg: 10 }],
            },
          ],
        });
        w.name = 'mutated';
        w.exercises[0]!.sets[0]!.weightKg = 999;
        w.exercises[0]!.sets.push({
          id: 'x',
          workoutExerciseId: 'x',
          setIndex: 5,
          source: 'added',
          completed: false,
        });
        const again = (await r.workouts.getById(w.id))!;
        expect(again.name).toBe('Día');
        expect(again.exercises[0]!.sets).toHaveLength(1);
        expect(again.exercises[0]!.sets[0]!.weightKg).toBe(10);
        const inProgress = (await r.workouts.getInProgress())!;
        inProgress.notes = 'mutated';
        expect((await r.workouts.getInProgress())?.notes).toBeUndefined();
      });
    });

    // -----------------------------------------------------------------------
    describe('settings', () => {
      it('returns defaults, merges updates and persists them', async () => {
        const r = await make();
        expect(await r.settings.get()).toEqual(DEFAULT_SETTINGS);
        expect(await r.settings.update({ unit: 'lb' })).toEqual({
          ...DEFAULT_SETTINGS,
          unit: 'lb',
        });
        const expected = { ...DEFAULT_SETTINGS, unit: 'lb', restTimerEnabled: false };
        expect(await r.settings.update({ restTimerEnabled: false })).toEqual(expected);
        expect(await r.settings.update({})).toEqual(expected);
        expect(await r.settings.get()).toEqual(expected);
      });

      it('restNotifications defaults to "unasked", persists and validates', async () => {
        const r = await make();
        expect((await r.settings.get()).restNotifications).toBe('unasked');
        expect((await r.settings.update({ restNotifications: 'on' })).restNotifications).toBe('on');
        expect((await r.settings.get()).restNotifications).toBe('on');
        expect((await r.settings.update({ unit: 'lb' })).restNotifications).toBe('on');
        await expect(
          r.settings.update({ restNotifications: 'maybe' as unknown as 'on' }),
        ).rejects.toBeInstanceOf(ValidationError);
        expect((await r.settings.get()).restNotifications).toBe('on');
      });

      it('ignores undefined keys and rejects invalid values', async () => {
        const r = await make();
        await r.settings.update({ unit: 'lb' });
        expect(await r.settings.update({ unit: undefined })).toMatchObject({ unit: 'lb' });
        await expect(
          r.settings.update({ unit: 'stone' as unknown as 'kg' }),
        ).rejects.toBeInstanceOf(ValidationError);
        expect((await r.settings.get()).unit).toBe('lb');
      });

      it('hintsSeen merges key by key and accessoriesEnabled persists (v6)', async () => {
        const r = await make();
        expect((await r.settings.get()).hintsSeen).toEqual({
          swipeSet: false,
          swipeWorkout: false,
          swipeTease: false,
        });
        expect((await r.settings.get()).accessoriesEnabled).toBe(false);
        await r.settings.update({ hintsSeen: { swipeSet: true } });
        await r.settings.update({ hintsSeen: { swipeTease: true }, accessoriesEnabled: true });
        expect(await r.settings.get()).toMatchObject({
          accessoriesEnabled: true,
          hintsSeen: { swipeSet: true, swipeWorkout: false, swipeTease: true },
        });
        await expect(
          r.settings.update({ hintsSeen: { swipeSet: 'yes' as unknown as boolean } }),
        ).rejects.toBeInstanceOf(ValidationError);
        await expect(
          r.settings.update({ hintsSeen: { other: true } as unknown as { swipeSet: boolean } }),
        ).rejects.toBeInstanceOf(ValidationError);
        await expect(
          r.settings.update({ accessoriesEnabled: 1 as unknown as boolean }),
        ).rejects.toBeInstanceOf(ValidationError);
        expect((await r.settings.get()).hintsSeen.swipeSet).toBe(true);
      });

      it('coachMode defaults to false, persists and validates', async () => {
        const r = await make();
        expect((await r.settings.get()).coachMode).toBe(false);
        expect((await r.settings.update({ coachMode: true })).coachMode).toBe(true);
        expect((await r.settings.update({ unit: 'lb' })).coachMode).toBe(true);
        await expect(
          r.settings.update({ coachMode: 'yes' as unknown as boolean }),
        ).rejects.toBeInstanceOf(ValidationError);
        expect((await r.settings.get()).coachMode).toBe(true);
      });

      it('returned settings are copies', async () => {
        const r = await make();
        const s = await r.settings.get();
        s.unit = 'lb';
        expect((await r.settings.get()).unit).toBe('kg');
      });
    });

    // -----------------------------------------------------------------------
    describe('groups (supersets and circuits, v5)', () => {
      /** A day with `n` planned exercises of one custom exercise, plus its ids. */
      async function dayWith(r: Repositories, n: number) {
        const exercise = await r.exercises.create({ name: 'E', muscleGroup: 'core' });
        const routine = await r.routines.create({ name: 'R' });
        const day = await r.routines.addDay(routine.id, { name: 'D' });
        const planned = await r.routines.addPlannedExercises(
          day.id,
          Array.from({ length: n }, () => ({ exerciseId: exercise.id })),
        );
        return { exercise, routine, day, ids: planned.map((p) => p.id) };
      }
      const dayOf = async (r: Repositories, dayId: string) => (await r.routines.getDay(dayId))!;
      const orderOf = async (r: Repositories, dayId: string) =>
        (await dayOf(r, dayId)).exercises.map((e) => e.id);
      const groupOfPlanned = async (r: Repositories, dayId: string, id: string) =>
        (await dayOf(r, dayId)).exercises.find((e) => e.id === id)?.groupId;
      const plannedTombstones = async (r: Repositories) =>
        (await r.backup.snapshot()).plannedGroups.filter((g) => g.deletedAt !== undefined);

      describe('planned groups', () => {
        it('create groups members at the first one keeping relative order, with default rests', async () => {
          const r = await make();
          const { day, ids } = await dayWith(r, 5);
          const [a, b, c, d, e] = ids as [string, string, string, string, string];
          const group = await r.routines.createPlannedGroup(day.id, [d, b]);
          expect(group).toMatchObject({
            dayId: day.id,
            restBetweenExercisesSeconds: 60,
            restBetweenRoundsSeconds: 180,
          });
          expect(group.deletedAt).toBeUndefined();
          expect(await orderOf(r, day.id)).toEqual([a, b, d, c, e]);
          const detail = await dayOf(r, day.id);
          expect(detail.exercises.map((x) => x.order)).toEqual([0, 1, 2, 3, 4]);
          expect(detail.exercises.map((x) => x.groupId)).toEqual([
            undefined,
            group.id,
            group.id,
            undefined,
            undefined,
          ]);
          expect(detail.groups).toEqual([group]);
        });

        it('create accepts custom rests and rejects invalid ones', async () => {
          const r = await make();
          const { day, ids } = await dayWith(r, 3);
          const two = [ids[0]!, ids[1]!];
          const group = await r.routines.createPlannedGroup(day.id, two, {
            restBetweenExercisesSeconds: 0,
            restBetweenRoundsSeconds: 90,
          });
          expect(group).toMatchObject({
            restBetweenExercisesSeconds: 0,
            restBetweenRoundsSeconds: 90,
          });
          await r.routines.deletePlannedGroup(group.id);
          for (const bad of [7, -15, 615, 1.5]) {
            await expect(
              r.routines.createPlannedGroup(day.id, two, { restBetweenExercisesSeconds: bad }),
            ).rejects.toBeInstanceOf(ValidationError);
            await expect(
              r.routines.createPlannedGroup(day.id, two, { restBetweenRoundsSeconds: bad }),
            ).rejects.toBeInstanceOf(ValidationError);
          }
          expect((await dayOf(r, day.id)).groups).toEqual([]);
        });

        it('create validates size, duplicates, membership and the day', async () => {
          const r = await make();
          const fx = await dayWith(r, 7);
          const other = await r.routines.addDay(fx.routine.id, { name: 'Otro' });
          const [foreign] = await r.routines.addPlannedExercises(other.id, [
            { exerciseId: fx.exercise.id },
          ]);
          const before = await orderOf(r, fx.day.id);
          const rejects = (ids: string[]) =>
            expect(r.routines.createPlannedGroup(fx.day.id, ids)).rejects.toBeInstanceOf(
              ValidationError,
            );
          await rejects([]);
          await rejects([fx.ids[0]!]);
          await rejects(fx.ids); // 7 > MAX_GROUP_SIZE
          await rejects([fx.ids[0]!, fx.ids[0]!]);
          await rejects([fx.ids[0]!, foreign!.id]);
          await expect(
            r.routines.createPlannedGroup(fx.day.id, [fx.ids[0]!, 'nope']),
          ).rejects.toBeInstanceOf(NotFoundError);
          await expect(
            r.routines.createPlannedGroup('nope', [fx.ids[0]!, fx.ids[1]!]),
          ).rejects.toBeInstanceOf(NotFoundError);
          // a group of exactly MAX_GROUP_SIZE is fine
          await r.routines.createPlannedGroup(fx.day.id, fx.ids.slice(0, 6));
          // an exercise that is already grouped cannot join another group
          await rejects([fx.ids[0]!, fx.ids[6]!]);
          expect(await orderOf(r, fx.day.id)).toEqual(before);
        });

        it('update patches one rest, validates it and bumps updatedAt', async () => {
          const r = await make();
          const { day, ids } = await dayWith(r, 2);
          const group = await r.routines.createPlannedGroup(day.id, ids);
          const updated = await r.routines.updatePlannedGroup(group.id, {
            restBetweenRoundsSeconds: 120,
          });
          expect(updated).toMatchObject({
            id: group.id,
            restBetweenExercisesSeconds: 60,
            restBetweenRoundsSeconds: 120,
          });
          expect(updated.updatedAt > group.updatedAt).toBe(true);
          expect((await dayOf(r, day.id)).groups).toEqual([updated]);
          await expect(
            r.routines.updatePlannedGroup(group.id, { restBetweenExercisesSeconds: 10 }),
          ).rejects.toBeInstanceOf(ValidationError);
          await expect(r.routines.updatePlannedGroup('nope', {})).rejects.toBeInstanceOf(
            NotFoundError,
          );
          await r.routines.deletePlannedGroup(group.id);
          await expect(r.routines.updatePlannedGroup(group.id, {})).rejects.toBeInstanceOf(
            NotFoundError,
          );
        });

        it('addTo places the new members right after the last one, up to the maximum', async () => {
          const r = await make();
          const { day, ids } = await dayWith(r, 8);
          const [a, b, c, d, e, f, g, h] = ids as string[] as [
            string,
            string,
            string,
            string,
            string,
            string,
            string,
            string,
          ];
          const group = await r.routines.createPlannedGroup(day.id, [a, b]);
          await r.routines.addToPlannedGroup(group.id, [e, c]);
          expect(await orderOf(r, day.id)).toEqual([a, b, c, e, d, f, g, h]);
          for (const id of [a, b, c, e]) expect(await groupOfPlanned(r, day.id, id)).toBe(group.id);
          expect(await groupOfPlanned(r, day.id, d)).toBeUndefined();
          await expect(r.routines.addToPlannedGroup(group.id, [a])).rejects.toBeInstanceOf(
            ValidationError,
          );
          await expect(r.routines.addToPlannedGroup(group.id, [d, f, g])).rejects.toBeInstanceOf(
            ValidationError,
          ); // 4 + 3 > 6
          await r.routines.addToPlannedGroup(group.id, [d, f]);
          await expect(r.routines.addToPlannedGroup(group.id, [g])).rejects.toBeInstanceOf(
            ValidationError,
          );
          await expect(r.routines.addToPlannedGroup('nope', [g])).rejects.toBeInstanceOf(
            NotFoundError,
          );
        });

        it('removeFrom places the exercise right after the group and dissolves a group left with one', async () => {
          const r = await make();
          const { day, ids } = await dayWith(r, 5);
          const [a, b, c, d, e] = ids as [string, string, string, string, string];
          const group = await r.routines.createPlannedGroup(day.id, [a, b, c]);
          await r.routines.removeFromPlannedGroup(a);
          expect(await orderOf(r, day.id)).toEqual([b, c, a, d, e]);
          expect(await groupOfPlanned(r, day.id, a)).toBeUndefined();
          expect((await dayOf(r, day.id)).groups.map((g) => g.id)).toEqual([group.id]);
          await expect(r.routines.removeFromPlannedGroup(a)).rejects.toBeInstanceOf(
            ValidationError,
          );

          await r.routines.removeFromPlannedGroup(c);
          expect(await orderOf(r, day.id)).toEqual([b, c, a, d, e]);
          const detail = await dayOf(r, day.id);
          expect(detail.groups).toEqual([]);
          expect(detail.exercises.every((x) => x.groupId === undefined)).toBe(true);
          const tombstones = await plannedTombstones(r);
          expect(tombstones.map((g) => g.id)).toEqual([group.id]);
        });

        it('deleting a member dissolves a group of two but not a group of three', async () => {
          const r = await make();
          const { day, ids } = await dayWith(r, 5);
          const [a, b, c, d, e] = ids as [string, string, string, string, string];
          const pair = await r.routines.createPlannedGroup(day.id, [a, b]);
          const trio = await r.routines.createPlannedGroup(day.id, [c, d, e]);
          await r.routines.deletePlannedExercise(a);
          let detail = await dayOf(r, day.id);
          expect(detail.exercises.map((x) => [x.id, x.order, x.groupId])).toEqual([
            [b, 0, undefined],
            [c, 1, trio.id],
            [d, 2, trio.id],
            [e, 3, trio.id],
          ]);
          expect(detail.groups.map((g) => g.id)).toEqual([trio.id]);
          expect((await plannedTombstones(r)).map((g) => g.id)).toEqual([pair.id]);

          await r.routines.deletePlannedExercise(d);
          detail = await dayOf(r, day.id);
          expect(detail.groups.map((g) => g.id)).toEqual([trio.id]);
          await r.routines.deletePlannedExercise(c);
          detail = await dayOf(r, day.id);
          expect(detail.groups).toEqual([]);
          expect(detail.exercises.map((x) => x.groupId)).toEqual([undefined, undefined]);
        });

        it('deletePlannedGroup ungroups without moving anything, leaves a tombstone and is idempotent', async () => {
          const r = await make();
          const { day, ids } = await dayWith(r, 4);
          const [a, b, c, d] = ids as [string, string, string, string];
          const group = await r.routines.createPlannedGroup(day.id, [b, c]);
          await r.routines.deletePlannedGroup(group.id);
          expect(await orderOf(r, day.id)).toEqual([a, b, c, d]);
          const detail = await dayOf(r, day.id);
          expect(detail.groups).toEqual([]);
          expect(detail.exercises.every((x) => x.groupId === undefined)).toBe(true);
          const [tomb] = await plannedTombstones(r);
          expect(tomb).toMatchObject({ id: group.id, dayId: day.id });
          expect(typeof tomb?.deletedAt).toBe('string');
          await r.routines.deletePlannedGroup(group.id); // no-op
          await expect(r.routines.deletePlannedGroup('nope')).rejects.toBeInstanceOf(NotFoundError);
        });

        it('restorePlannedGroup undoes "Desagrupar" with the same id and rests', async () => {
          const r = await make();
          const { day, ids } = await dayWith(r, 4);
          const [a, b, c, d] = ids as [string, string, string, string];
          const group = await r.routines.createPlannedGroup(day.id, [b, c], {
            restBetweenExercisesSeconds: 30,
            restBetweenRoundsSeconds: 150,
          });
          await r.routines.deletePlannedGroup(group.id);
          const restored = await r.routines.restorePlannedGroup(group.id, [b, c]);
          expect(restored).toMatchObject({
            id: group.id,
            restBetweenExercisesSeconds: 30,
            restBetweenRoundsSeconds: 150,
          });
          expect(restored.deletedAt).toBeUndefined();
          const detail = await dayOf(r, day.id);
          expect(detail.groups.map((g) => g.id)).toEqual([group.id]);
          expect(await orderOf(r, day.id)).toEqual([a, b, c, d]);
          expect(await plannedTombstones(r)).toEqual([]);
          await expect(r.routines.restorePlannedGroup(group.id, [b, c])).rejects.toBeInstanceOf(
            ValidationError,
          ); // not deleted
          await r.routines.deletePlannedGroup(group.id);
          await expect(r.routines.restorePlannedGroup(group.id, [b])).rejects.toBeInstanceOf(
            ValidationError,
          );
        });

        it('reorder that splits a group is rejected; moving the whole block is fine', async () => {
          const r = await make();
          const { day, ids } = await dayWith(r, 4);
          const [a, b, c, d] = ids as [string, string, string, string];
          await r.routines.createPlannedGroup(day.id, [b, c]);
          await expect(
            r.routines.reorderPlannedExercises(day.id, [b, a, c, d]),
          ).rejects.toBeInstanceOf(ValidationError);
          expect(await orderOf(r, day.id)).toEqual([a, b, c, d]);
          await r.routines.reorderPlannedExercises(day.id, [a, d, c, b]); // swaps A1/A2
          expect(await orderOf(r, day.id)).toEqual([a, d, c, b]);
          await r.routines.reorderPlannedExercises(day.id, [c, b, a, d]); // block to the front
          expect(await orderOf(r, day.id)).toEqual([c, b, a, d]);
        });

        it('groups come in the order of their first member', async () => {
          const r = await make();
          const { day, ids } = await dayWith(r, 4);
          const [a, b, c, d] = ids as [string, string, string, string];
          const g1 = await r.routines.createPlannedGroup(day.id, [c, d]);
          const g2 = await r.routines.createPlannedGroup(day.id, [a, b]);
          expect((await dayOf(r, day.id)).groups.map((g) => g.id)).toEqual([g2.id, g1.id]);
          await r.routines.reorderPlannedExercises(day.id, [c, d, a, b]);
          expect((await dayOf(r, day.id)).groups.map((g) => g.id)).toEqual([g1.id, g2.id]);
        });

        it('a group left with one member (or split) by a strange merge reads as dissolved', async () => {
          const r = await make();
          const { day, ids } = await dayWith(r, 4);
          const [a, b, c, d] = ids as [string, string, string, string];
          const g1 = await r.routines.createPlannedGroup(day.id, [a, b]);
          const g2 = await r.routines.createPlannedGroup(day.id, [c, d]);
          const snapshot = await r.backup.snapshot();
          for (const p of snapshot.plannedExercises) {
            if (p.id === b) delete p.groupId; // g1 keeps a single member
            if (p.id === c) p.order = 3; // g2 is no longer contiguous: d, ?, c
            if (p.id === d) p.order = 1;
            if (p.id === a) p.order = 0;
            if (p.id === b) p.order = 2;
          }
          await r.backup.restore(snapshot);
          const detail = await dayOf(r, day.id);
          expect(detail.groups).toEqual([]);
          expect(detail.exercises.every((x) => x.groupId === undefined)).toBe(true);
          // the rows are still there: nothing was lost, only the read changed
          const raw = (await r.backup.snapshot()).plannedGroups.map((g) => g.id).sort();
          expect(raw).toEqual([g1.id, g2.id].sort());
        });

        it('duplicate copies the groups with new ids and leaves the original alone', async () => {
          const r = await make();
          const { routine, day, ids } = await dayWith(r, 4);
          const [a, b, c, d] = ids as [string, string, string, string];
          const g = await r.routines.createPlannedGroup(day.id, [b, c], {
            restBetweenExercisesSeconds: 15,
            restBetweenRoundsSeconds: 120,
          });
          await r.routines.createPlannedGroup(day.id, [a, d]);
          expect(await orderOf(r, day.id)).toEqual([a, d, b, c]);
          const copy = await r.routines.duplicate(routine.id);
          const copyDay = (await r.routines.getById(copy.id))!.days[0]!;
          expect(copyDay.groups).toHaveLength(2);
          expect(copyDay.groups.every((x) => x.id !== g.id && x.dayId === copyDay.id)).toBe(true);
          const copied = copyDay.groups.find((x) => x.restBetweenRoundsSeconds === 120)!;
          expect(copied).toMatchObject({ restBetweenExercisesSeconds: 15 });
          const members = copyDay.exercises.filter((x) => x.groupId === copied.id);
          expect(members).toHaveLength(2);
          expect(copyDay.exercises.map((x) => x.order)).toEqual([0, 1, 2, 3]);
          const original = await dayOf(r, day.id);
          expect(original.groups.map((x) => x.id)).toContain(g.id);
          expect(original.exercises.filter((x) => x.groupId === g.id).map((x) => x.id)).toEqual([
            b,
            c,
          ]);
          expect(copyDay.exercises.map((x) => x.groupId === copied.id)).toEqual([
            false,
            false,
            true,
            true,
          ]);
          // changing the copy does not touch the original
          await r.routines.deletePlannedGroup(copied.id);
          expect((await dayOf(r, day.id)).groups.map((x) => x.id)).toContain(g.id);
        });

        it('deleting a day or a routine leaves tombstones for its groups', async () => {
          const r = await make();
          const one = await dayWith(r, 2);
          const g1 = await r.routines.createPlannedGroup(one.day.id, one.ids);
          const second = await r.routines.addDay(one.routine.id, { name: 'Otro' });
          const planned = await r.routines.addPlannedExercises(second.id, [
            { exerciseId: one.exercise.id },
            { exerciseId: one.exercise.id },
          ]);
          const g2 = await r.routines.createPlannedGroup(
            second.id,
            planned.map((p) => p.id),
          );
          await r.routines.deleteDay(one.day.id);
          let tombstones = await plannedTombstones(r);
          expect(tombstones.map((g) => g.id)).toEqual([g1.id]);
          expect((await dayOf(r, second.id)).groups.map((g) => g.id)).toEqual([g2.id]);
          await r.routines.delete(one.routine.id);
          tombstones = await plannedTombstones(r);
          expect(tombstones.map((g) => g.id).sort()).toEqual([g1.id, g2.id].sort());
          expect((await r.backup.snapshot()).plannedExercises).toEqual([]);
        });

        it('snapshot and restore carry groups, memberships and tombstones', async () => {
          const r = await make();
          const { day, ids } = await dayWith(r, 4);
          const live = await r.routines.createPlannedGroup(day.id, [ids[0]!, ids[1]!]);
          const dead = await r.routines.createPlannedGroup(day.id, [ids[2]!, ids[3]!]);
          await r.routines.deletePlannedGroup(dead.id);
          const snap = await r.backup.snapshot();
          expect(snap.plannedGroups.map((g) => g.id).sort()).toEqual([live.id, dead.id].sort());
          const other = await make();
          await other.backup.restore(snap);
          expect(await other.backup.snapshot()).toEqual(snap);
          expect((await dayOf(other, day.id)).groups.map((g) => g.id)).toEqual([live.id]);
        });

        it('returned groups are copies', async () => {
          const r = await make();
          const { day, ids } = await dayWith(r, 2);
          const group = await r.routines.createPlannedGroup(day.id, ids);
          group.restBetweenRoundsSeconds = 15;
          const detail = await dayOf(r, day.id);
          detail.groups[0]!.restBetweenRoundsSeconds = 15;
          expect((await dayOf(r, day.id)).groups[0]!.restBetweenRoundsSeconds).toBe(180);
        });
      });

      describe('workout groups', () => {
        async function workoutWith(r: Repositories, n: number) {
          const exercise = await r.exercises.create({ name: 'E', muscleGroup: 'core' });
          const workout = await r.workouts.create(workoutInput(Array(n).fill(exercise.id)));
          return { exercise, workout, ids: workout.exercises.map((e) => e.id) };
        }
        const detailOf = async (r: Repositories, id: string) => (await r.workouts.getById(id))!;
        const orderOfW = async (r: Repositories, id: string) =>
          (await detailOf(r, id)).exercises.map((e) => e.id);
        const wTombstones = async (r: Repositories) =>
          (await r.backup.snapshot()).workoutGroups.filter((g) => g.deletedAt !== undefined);

        it('a new workout has no groups', async () => {
          const r = await make();
          const { workout } = await workoutWith(r, 2);
          expect(workout.groups).toEqual([]);
          expect(workout.planGroupsSnapshot).toBeUndefined();
          expect(workout.exercises.every((e) => e.groupId === undefined)).toBe(true);
        });

        it('create copies NewWorkoutInput.groups and groupIndex, plannedGroupId and planGroupsSnapshot', async () => {
          const r = await make();
          const e = await r.exercises.create({ name: 'E', muscleGroup: 'core' });
          const input = workoutInput([e.id, e.id, e.id, e.id, e.id]);
          input.groups = [
            {
              plannedGroupId: 'pg-1',
              restBetweenExercisesSeconds: 30,
              restBetweenRoundsSeconds: 120,
            },
            { restBetweenExercisesSeconds: 0, restBetweenRoundsSeconds: 60 },
          ];
          input.exercises[1]!.groupIndex = 0;
          input.exercises[2]!.groupIndex = 0;
          input.exercises[3]!.groupIndex = 1;
          input.exercises[4]!.groupIndex = 1;
          input.planGroupsSnapshot = [
            {
              plannedGroupId: 'pg-1',
              memberIds: ['p1', 'p2'],
              restBetweenExercisesSeconds: 30,
              restBetweenRoundsSeconds: 120,
            },
          ];
          const created = await r.workouts.create(input);
          expect(created.groups).toHaveLength(2);
          const [g0, g1] = created.groups as [
            (typeof created.groups)[0],
            (typeof created.groups)[0],
          ];
          expect(g0).toMatchObject({
            workoutId: created.id,
            plannedGroupId: 'pg-1',
            restBetweenExercisesSeconds: 30,
            restBetweenRoundsSeconds: 120,
          });
          expect(g1.plannedGroupId).toBeUndefined();
          expect(created.exercises.map((x) => x.groupId)).toEqual([
            undefined,
            g0.id,
            g0.id,
            g1.id,
            g1.id,
          ]);
          expect(created.planGroupsSnapshot).toEqual(input.planGroupsSnapshot);
          expect(await detailOf(r, created.id)).toEqual(created);
          expect((await r.workouts.getInProgress())?.planGroupsSnapshot).toEqual(
            input.planGroupsSnapshot,
          );
        });

        it('create rejects groups that are too small, too big, non contiguous or out of range', async () => {
          const r = await make();
          const e = await r.exercises.create({ name: 'E', muscleGroup: 'core' });
          const rests = { restBetweenExercisesSeconds: 60, restBetweenRoundsSeconds: 180 };
          const build = (n: number, indexes: (number | undefined)[]) => {
            const input = workoutInput(Array(n).fill(e.id));
            input.groups = [rests];
            indexes.forEach((g, i) => {
              if (g !== undefined) input.exercises[i]!.groupIndex = g;
            });
            return input;
          };
          const bad = [
            build(3, [0, undefined, undefined]), // one member
            build(3, [undefined, undefined, undefined]), // group without members
            build(3, [0, undefined, 0]), // not contiguous
            build(7, [0, 0, 0, 0, 0, 0, 0]), // 7 > MAX_GROUP_SIZE
            build(2, [1, 1]), // no such group
          ];
          for (const input of bad) {
            await expect(r.workouts.create(input)).rejects.toBeInstanceOf(ValidationError);
          }
          const badRests = build(2, [0, 0]);
          badRests.groups = [{ restBetweenExercisesSeconds: 7, restBetweenRoundsSeconds: 180 }];
          await expect(r.workouts.create(badRests)).rejects.toBeInstanceOf(ValidationError);
          expect(await r.workouts.getInProgress()).toBeNull();
          expect((await r.backup.snapshot()).workoutGroups).toEqual([]);
        });

        it('createWorkoutGroup moves members together, with default rests and "added" groups', async () => {
          const r = await make();
          const { workout, ids } = await workoutWith(r, 5);
          const [a, b, c, d, e] = ids as [string, string, string, string, string];
          const group = await r.workouts.createWorkoutGroup(workout.id, [d, b]);
          expect(group).toMatchObject({
            workoutId: workout.id,
            restBetweenExercisesSeconds: 60,
            restBetweenRoundsSeconds: 180,
          });
          expect(group.plannedGroupId).toBeUndefined();
          expect(await orderOfW(r, workout.id)).toEqual([a, b, d, c, e]);
          const detail = await detailOf(r, workout.id);
          expect(detail.exercises.map((x) => x.order)).toEqual([0, 1, 2, 3, 4]);
          expect(detail.groups).toEqual([group]);
          await expect(r.workouts.createWorkoutGroup(workout.id, [a])).rejects.toBeInstanceOf(
            ValidationError,
          );
          await expect(r.workouts.createWorkoutGroup(workout.id, [a, b])).rejects.toBeInstanceOf(
            ValidationError,
          ); // b is grouped
          await expect(r.workouts.createWorkoutGroup('nope', [a, c])).rejects.toBeInstanceOf(
            NotFoundError,
          );
        });

        it('update, addTo, removeFrom and delete follow the planned rules', async () => {
          const r = await make();
          const { workout, ids } = await workoutWith(r, 6);
          const [a, b, c, d, e, f] = ids as [string, string, string, string, string, string];
          const group = await r.workouts.createWorkoutGroup(workout.id, [a, b]);
          const updated = await r.workouts.updateWorkoutGroup(group.id, {
            restBetweenExercisesSeconds: 0,
          });
          expect(updated).toMatchObject({
            restBetweenExercisesSeconds: 0,
            restBetweenRoundsSeconds: 180,
          });
          await expect(
            r.workouts.updateWorkoutGroup(group.id, { restBetweenRoundsSeconds: 1000 }),
          ).rejects.toBeInstanceOf(ValidationError);

          await r.workouts.addToWorkoutGroup(group.id, [d]);
          expect(await orderOfW(r, workout.id)).toEqual([a, b, d, c, e, f]);
          await expect(r.workouts.addToWorkoutGroup(group.id, [a])).rejects.toBeInstanceOf(
            ValidationError,
          );
          await expect(r.workouts.addToWorkoutGroup(group.id, ['nope'])).rejects.toBeInstanceOf(
            NotFoundError,
          );
          await r.workouts.addToWorkoutGroup(group.id, [c, e, f]);

          await r.workouts.removeFromWorkoutGroup(a);
          expect(await orderOfW(r, workout.id)).toEqual([b, d, c, e, f, a]);
          expect((await detailOf(r, workout.id)).groups.map((g) => g.id)).toEqual([group.id]);
          await expect(r.workouts.removeFromWorkoutGroup(a)).rejects.toBeInstanceOf(
            ValidationError,
          );

          await r.workouts.deleteWorkoutGroup(group.id);
          const detail = await detailOf(r, workout.id);
          expect(detail.groups).toEqual([]);
          expect(detail.exercises.every((x) => x.groupId === undefined)).toBe(true);
          expect(await orderOfW(r, workout.id)).toEqual([b, d, c, e, f, a]);
          expect((await wTombstones(r)).map((g) => g.id)).toEqual([group.id]);
          await r.workouts.deleteWorkoutGroup(group.id); // idempotent
        });

        it('removing a member dissolves a group left with one', async () => {
          const r = await make();
          const { workout, ids } = await workoutWith(r, 4);
          const [a, b, c, d] = ids as [string, string, string, string];
          const pair = await r.workouts.createWorkoutGroup(workout.id, [a, b]);
          await r.workouts.removeWorkoutExercise(a);
          const detail = await detailOf(r, workout.id);
          expect(detail.groups).toEqual([]);
          expect(detail.exercises.map((x) => [x.id, x.order, x.groupId])).toEqual([
            [b, 0, undefined],
            [c, 1, undefined],
            [d, 2, undefined],
          ]);
          expect((await wTombstones(r)).map((g) => g.id)).toEqual([pair.id]);

          const bigger = await r.workouts.createWorkoutGroup(workout.id, [b, c, d]);
          await r.workouts.removeWorkoutExercise(c);
          expect((await detailOf(r, workout.id)).groups.map((g) => g.id)).toEqual([bigger.id]);
          await r.workouts.removeWorkoutExercise(d);
          expect((await detailOf(r, workout.id)).groups).toEqual([]);
        });

        it('an exercise added after one of the members goes after the group, never inside it', async () => {
          const r = await make();
          const { workout, exercise, ids } = await workoutWith(r, 4);
          const [a, b, c, d] = ids as [string, string, string, string];
          const group = await r.workouts.createWorkoutGroup(workout.id, [b, c]);
          const [added] = await r.workouts.addWorkoutExercises(
            workout.id,
            [{ ...workoutInput([exercise.id]).exercises[0]! }],
            { afterOrder: 1 }, // between b and c
          );
          expect(await orderOfW(r, workout.id)).toEqual([a, b, c, added!.id, d]);
          const detail = await detailOf(r, workout.id);
          expect(detail.groups.map((g) => g.id)).toEqual([group.id]);
          expect(detail.exercises.map((x) => x.groupId)).toEqual([
            undefined,
            group.id,
            group.id,
            undefined,
            undefined,
          ]);
          // before the group and after it behave as always
          const [first] = await r.workouts.addWorkoutExercises(
            workout.id,
            [{ ...workoutInput([exercise.id]).exercises[0]! }],
            { afterOrder: 0 },
          );
          expect((await orderOfW(r, workout.id)).slice(0, 2)).toEqual([a, first!.id]);
        });

        it('reorder that splits a group is rejected; the block can move', async () => {
          const r = await make();
          const { workout, ids } = await workoutWith(r, 4);
          const [a, b, c, d] = ids as [string, string, string, string];
          await r.workouts.createWorkoutGroup(workout.id, [b, c]);
          await expect(
            r.workouts.reorderWorkoutExercises(workout.id, [b, a, c, d]),
          ).rejects.toBeInstanceOf(ValidationError);
          expect(await orderOfW(r, workout.id)).toEqual([a, b, c, d]);
          await r.workouts.reorderWorkoutExercises(workout.id, [a, c, b, d]);
          await r.workouts.reorderWorkoutExercises(workout.id, [c, b, a, d]);
          expect(await orderOfW(r, workout.id)).toEqual([c, b, a, d]);
        });

        it('discarding a workout takes its groups with it; finished ones keep them', async () => {
          const r = await make();
          const { workout, ids } = await workoutWith(r, 2);
          await r.workouts.createWorkoutGroup(workout.id, ids);
          expect((await r.backup.snapshot()).workoutGroups).toHaveLength(1);
          await r.workouts.discard(workout.id);
          expect((await r.backup.snapshot()).workoutGroups).toEqual([]);

          const kept = await workoutWith(r, 2);
          const group = await r.workouts.createWorkoutGroup(kept.workout.id, kept.ids);
          await r.workouts.update(kept.workout.id, { finishedAt: '2026-01-02T00:00:00.000Z' });
          expect((await detailOf(r, kept.workout.id)).groups).toEqual([group]);
        });

        it('a workout group left with one member by a strange merge reads as dissolved', async () => {
          const r = await make();
          const { workout, ids } = await workoutWith(r, 3);
          await r.workouts.createWorkoutGroup(workout.id, [ids[0]!, ids[1]!]);
          const snapshot = await r.backup.snapshot();
          for (const e of snapshot.workoutExercises) if (e.id === ids[1]) delete e.groupId;
          await r.backup.restore(snapshot);
          const detail = await detailOf(r, workout.id);
          expect(detail.groups).toEqual([]);
          expect(detail.exercises.every((x) => x.groupId === undefined)).toBe(true);
        });

        it('snapshot and restore carry workout groups, tombstones and the plan snapshot', async () => {
          const r = await make();
          const { workout, ids } = await workoutWith(r, 4);
          await r.workouts.update(workout.id, { finishedAt: '2026-01-02T00:00:00.000Z' });
          const live = await r.workouts.createWorkoutGroup(workout.id, [ids[0]!, ids[1]!]);
          const dead = await r.workouts.createWorkoutGroup(workout.id, [ids[2]!, ids[3]!]);
          await r.workouts.deleteWorkoutGroup(dead.id);
          const snap = await r.backup.snapshot();
          expect(snap.workoutGroups.map((g) => g.id).sort()).toEqual([live.id, dead.id].sort());
          const other = await make();
          await other.backup.restore(snap);
          expect(await other.backup.snapshot()).toEqual(snap);
          expect((await detailOf(other, workout.id)).groups.map((g) => g.id)).toEqual([live.id]);
        });
      });
    });

    // -----------------------------------------------------------------------
    describe('accessories (v6)', () => {
      const STRAPS = 'seed-accessory-straps';
      const BELT = 'seed-accessory-belt';
      const WRAPS = 'seed-accessory-wrist_wraps';
      const CHALK = 'seed-accessory-chalk';

      /** One exercise, a workout with 3 sets of it; `sets` carry the given accessories. */
      async function trained(
        r: Repositories,
        accessoryIds: (string[] | undefined)[] = [],
        extra: Partial<NewWorkoutInput> = {},
      ) {
        const e = await r.exercises.create({ name: 'Remo', muscleGroup: 'back' });
        const w = await r.workouts.create({
          kind: 'free',
          name: 'Libre',
          ...extra,
          exercises: [
            {
              exerciseId: e.id,
              plannedSets: 3,
              plannedReps: '3 × 10',
              plannedSetReps: ['10', '10', '10'],
              sets: [0, 1, 2].map((i) => ({
                weightKg: 50,
                ...(accessoryIds[i] ? { accessoryIds: accessoryIds[i] } : {}),
              })),
            },
          ],
        });
        return { e, w, sets: w.exercises[0]!.sets };
      }

      it('always has the 6 catalog accessories, hidden, in order', async () => {
        const r = await make();
        const list = await r.accessories.list();
        expect(list.map((a) => [a.id, a.seedKey, a.isCustom, a.isVisible, a.order])).toEqual([
          ['seed-accessory-straps', 'straps', false, false, 0],
          ['seed-accessory-belt', 'belt', false, false, 1],
          ['seed-accessory-wrist_wraps', 'wrist_wraps', false, false, 2],
          ['seed-accessory-knee_sleeves', 'knee_sleeves', false, false, 3],
          ['seed-accessory-elbow_sleeves', 'elbow_sleeves', false, false, 4],
          ['seed-accessory-chalk', 'chalk', false, false, 5],
        ]);
        expect(list[1]).toMatchObject({
          name: 'Cinturón',
          defaultPatterns: ['squat', 'hinge'],
          ownerId: LOCAL_USER_ID,
          createdBy: LOCAL_USER_ID,
        });
      });

      it('create makes a visible custom accessory at the end', async () => {
        const r = await make();
        const a = await r.accessories.create({ name: '  Tobilleras ' });
        expect(a).toMatchObject({
          name: 'Tobilleras',
          isCustom: true,
          isVisible: true,
          order: 6,
          defaultPatterns: [],
          ownerId: LOCAL_USER_ID,
        });
        expect('seedKey' in a).toBe(false);
        expect((await r.accessories.list()).map((x) => x.id)).toContain(a.id);
        const b = await r.accessories.create({ name: 'Tiras' });
        expect(b.order).toBe(7);
      });

      it('names are 1..14 characters and unique without case among live accessories', async () => {
        const r = await make();
        await expect(r.accessories.create({ name: '   ' })).rejects.toBeInstanceOf(ValidationError);
        await expect(r.accessories.create({ name: 'x'.repeat(15) })).rejects.toBeInstanceOf(
          ValidationError,
        );
        expect((await r.accessories.create({ name: 'x'.repeat(14) })).name).toHaveLength(14);
        await expect(r.accessories.create({ name: 'STRAPS' })).rejects.toBeInstanceOf(
          ValidationError,
        );
        const mine = await r.accessories.create({ name: 'Mi cosa' });
        await expect(r.accessories.create({ name: 'mi COSA' })).rejects.toBeInstanceOf(
          ValidationError,
        );
        // Renaming to its own name (other case) is fine, to another's is not.
        expect((await r.accessories.update(mine.id, { name: 'MI COSA' })).name).toBe('MI COSA');
        await expect(r.accessories.update(mine.id, { name: 'cinturón' })).rejects.toBeInstanceOf(
          ValidationError,
        );
        // A deleted name is free again.
        await r.accessories.delete(mine.id);
        expect((await r.accessories.create({ name: 'mi cosa' })).name).toBe('mi cosa');
      });

      it('update ticks and unticks (catalog included) but only renames custom ones', async () => {
        const r = await make();
        const ticked = await r.accessories.update(STRAPS, { isVisible: true });
        expect(ticked.isVisible).toBe(true);
        expect((await r.accessories.list())[0]?.isVisible).toBe(true);
        expect((await r.accessories.update(STRAPS, { isVisible: false })).isVisible).toBe(false);
        await expect(r.accessories.update(STRAPS, { name: 'Otro' })).rejects.toBeInstanceOf(
          ValidationError,
        );
        await expect(r.accessories.update('nope', { isVisible: true })).rejects.toBeInstanceOf(
          NotFoundError,
        );
      });

      it('delete is soft, custom only, and keeps the rows of old sets', async () => {
        const r = await make();
        await expect(r.accessories.delete(STRAPS)).rejects.toBeInstanceOf(ValidationError);
        const mine = await r.accessories.create({ name: 'Mi cosa' });
        const { w } = await trained(r, [[mine.id]]);
        await r.accessories.delete(mine.id);
        expect((await r.accessories.list()).map((a) => a.id)).not.toContain(mine.id);
        const all = await r.accessories.list({ includeDeleted: true });
        expect(all.find((a) => a.id === mine.id)?.deletedAt).toBeDefined();
        expect((await r.workouts.getById(w.id))!.exercises[0]!.sets[0]!.accessoryIds).toEqual([
          mine.id,
        ]);
        await expect(r.accessories.delete(mine.id)).rejects.toBeInstanceOf(NotFoundError);
        await expect(r.accessories.update(mine.id, { isVisible: false })).rejects.toBeInstanceOf(
          NotFoundError,
        );
      });

      it('exercises have a movementPattern: "isolation" by default, settable and editable', async () => {
        const r = await make();
        const plain = await r.exercises.create({ name: 'A', muscleGroup: 'core' });
        expect(plain.movementPattern).toBe('isolation');
        const pull = await r.exercises.create({
          name: 'B',
          muscleGroup: 'back',
          movementPattern: 'pull',
        });
        expect(pull.movementPattern).toBe('pull');
        expect((await r.exercises.getById(pull.id))?.movementPattern).toBe('pull');
        expect(
          (await r.exercises.update(pull.id, { movementPattern: 'hinge' })).movementPattern,
        ).toBe('hinge');
        expect((await r.exercises.update(pull.id, { name: 'C' })).movementPattern).toBe('hinge');
        await expect(
          r.exercises.create({ name: 'D', muscleGroup: 'core', movementPattern: 'x' as never }),
        ).rejects.toBeInstanceOf(ValidationError);
      });

      it('the seeded catalog has a movementPattern', async () => {
        const r = await make(true);
        expect((await r.exercises.getById('seed-squat'))?.movementPattern).toBe('squat');
        expect((await r.exercises.getById('seed-pull-up'))?.movementPattern).toBe('pull');
        expect((await r.exercises.getById('seed-leg-press'))?.movementPattern).toBe('push_lower');
        expect((await r.exercises.getById('seed-hip-thrust'))?.movementPattern).toBe('hinge');
        expect((await r.exercises.getById('seed-barbell-curl'))?.movementPattern).toBe('isolation');
      });

      it('exercise accessories: set (in order), replace, reset, limit 3', async () => {
        const r = await make();
        const e = await r.exercises.create({ name: 'Remo', muscleGroup: 'back' });
        expect(await r.accessories.getExerciseAccessories(e.id)).toEqual([]);
        const rows = await r.accessories.setExerciseAccessories(e.id, [CHALK, STRAPS, STRAPS]);
        expect(rows.map((x) => [x.exerciseId, x.accessoryId, x.order])).toEqual([
          [e.id, CHALK, 0],
          [e.id, STRAPS, 1],
        ]);
        expect((await r.exercises.getById(e.id))?.accessoriesChosen).toBe(true);
        expect(
          (await r.accessories.getExerciseAccessories(e.id)).map((x) => x.accessoryId),
        ).toEqual([CHALK, STRAPS]);
        // "ninguno" is a choice too.
        expect(await r.accessories.setExerciseAccessories(e.id, [])).toEqual([]);
        expect((await r.exercises.getById(e.id))?.accessoriesChosen).toBe(true);
        await expect(
          r.accessories.setExerciseAccessories(e.id, [STRAPS, BELT, WRAPS, CHALK]),
        ).rejects.toBeInstanceOf(ValidationError);
        await expect(r.accessories.setExerciseAccessories(e.id, ['nope'])).rejects.toBeInstanceOf(
          NotFoundError,
        );
        await expect(r.accessories.setExerciseAccessories('nope', [])).rejects.toBeInstanceOf(
          NotFoundError,
        );
        await r.accessories.setExerciseAccessories(e.id, [BELT]);
        await r.accessories.resetExerciseAccessories(e.id);
        expect(await r.accessories.getExerciseAccessories(e.id)).toEqual([]);
        expect('accessoriesChosen' in (await r.exercises.getById(e.id))!).toBe(false);
      });

      it('deleting a custom exercise removes its accessory rows', async () => {
        const r = await make();
        const e = await r.exercises.create({ name: 'Remo', muscleGroup: 'back' });
        await r.accessories.setExerciseAccessories(e.id, [STRAPS]);
        expect(await r.exercises.delete(e.id)).toBe('deleted');
        expect((await r.backup.snapshot()).exerciseAccessories).toEqual([]);
      });

      it('sets are created with accessories, read in accessory order; unknown ones are dropped', async () => {
        const r = await make();
        const mine = await r.accessories.create({ name: 'Mi cosa' });
        const gone = await r.accessories.create({ name: 'Borrada' });
        await r.accessories.delete(gone.id);
        const { w, sets } = await trained(r, [
          [mine.id, CHALK, STRAPS, STRAPS],
          ['nope', gone.id],
          undefined,
        ]);
        expect(sets[0]?.accessoryIds).toEqual([STRAPS, CHALK, mine.id]);
        expect('accessoryIds' in sets[1]!).toBe(false);
        expect('accessoryIds' in sets[2]!).toBe(false);
        const read = (await r.workouts.getById(w.id))!.exercises[0]!.sets;
        expect(read.map((s) => s.accessoryIds)).toEqual([
          [STRAPS, CHALK, mine.id],
          undefined,
          undefined,
        ]);
        const link = (await r.backup.snapshot()).workoutSetAccessories;
        expect(link.map((x) => x.accessoryId).sort()).toEqual([CHALK, STRAPS, mine.id].sort());
        expect(link.every((x) => x.workoutSetId === sets[0]!.id && x.createdAt)).toBe(true);
      });

      it('accessoriesTracked is stored on create and absent otherwise', async () => {
        const r = await make();
        const { w } = await trained(r, [], { accessoriesTracked: true });
        expect((await r.workouts.getById(w.id))?.accessoriesTracked).toBe(true);
        expect((await r.workouts.getInProgress())?.accessoriesTracked).toBe(true);
        const { w: other } = await trained(r);
        expect('accessoriesTracked' in (await r.workouts.getById(other.id))!).toBe(false);
      });

      it('setSetAccessories replaces, de-duplicates and rejects unknown ids', async () => {
        const r = await make();
        const { sets } = await trained(r, [[STRAPS]]);
        const set = sets[0]!;
        const next = await r.workouts.setSetAccessories(set.id, [CHALK, BELT, CHALK]);
        expect(next).toMatchObject({ id: set.id, accessoryIds: [BELT, CHALK] });
        await expect(r.workouts.setSetAccessories(set.id, [STRAPS, 'nope'])).rejects.toBeInstanceOf(
          NotFoundError,
        );
        // Nothing changed by the failed call, and updateSet keeps them.
        expect((await r.workouts.updateSet(set.id, { weightKg: 55 })).accessoryIds).toEqual([
          BELT,
          CHALK,
        ]);
        const cleared = await r.workouts.setSetAccessories(set.id, []);
        expect('accessoryIds' in cleared).toBe(false);
        await expect(r.workouts.setSetAccessories('nope', [])).rejects.toBeInstanceOf(
          NotFoundError,
        );
      });

      it('setSetAccessories works on completed sets and shows up in history', async () => {
        const r = await make();
        const { e, w, sets } = await trained(r);
        await r.workouts.updateSet(sets[0]!.id, {
          completed: true,
          completedAt: '2026-01-01T10:00:00.000Z',
        });
        await r.workouts.setSetAccessories(sets[0]!.id, [STRAPS]);
        await r.workouts.update(w.id, { finishedAt: '2026-01-01T11:00:00.000Z' });
        const [entry] = await r.workouts.getExerciseHistory(e.id);
        expect(entry?.sets.map((s) => s.accessoryIds)).toEqual([[STRAPS], undefined, undefined]);
      });

      it('addSet copies the accessories of the previous set; removeSet drops its rows', async () => {
        const r = await make();
        const gone = await r.accessories.create({ name: 'Borrada' });
        const { w, sets } = await trained(r, [undefined, undefined, [STRAPS, gone.id]]);
        const we = w.exercises[0]!;
        await r.accessories.delete(gone.id);
        const added = await r.workouts.addSet(we.id);
        expect(added).toMatchObject({ setIndex: 3, source: 'added', accessoryIds: [STRAPS] });
        const plain = await trained(r);
        const noAcc = await r.workouts.addSet(plain.w.exercises[0]!.id);
        expect('accessoryIds' in noAcc).toBe(false);
        await r.workouts.removeSet(added.id);
        await r.workouts.removeSet(sets[2]!.id);
        expect((await r.backup.snapshot()).workoutSetAccessories).toEqual([]);
      });

      it('discard and removeWorkoutExercise keep the links consistent', async () => {
        const r = await make();
        const { w } = await trained(r, [[STRAPS], [BELT]]);
        const kept = await trained(r, [[CHALK]]);
        expect((await r.backup.snapshot()).workoutSetAccessories).toHaveLength(3);
        await r.workouts.removeWorkoutExercise(w.exercises[0]!.id);
        expect((await r.backup.snapshot()).workoutSetAccessories).toHaveLength(1);
        await r.workouts.discard(kept.w.id);
        expect((await r.backup.snapshot()).workoutSetAccessories).toEqual([]);
      });

      it('addWorkoutExercises takes the accessories of its sets', async () => {
        const r = await make();
        const { w } = await trained(r);
        const e2 = await r.exercises.create({ name: 'Otro', muscleGroup: 'back' });
        const [added] = await r.workouts.addWorkoutExercises(w.id, [
          {
            exerciseId: e2.id,
            plannedSets: 2,
            plannedReps: '2 × 10',
            plannedSetReps: ['10', '10'],
            sets: [{ accessoryIds: [CHALK] }, {}],
          },
        ]);
        expect(added?.sets.map((s) => s.accessoryIds)).toEqual([[CHALK], undefined]);
      });

      it('snapshot and restore carry accessories, set links and exercise links', async () => {
        const a = await make();
        const mine = await a.accessories.create({ name: 'Mi cosa' });
        await a.accessories.update(STRAPS, { isVisible: true });
        const { e, w } = await trained(a, [[mine.id, STRAPS]], { accessoriesTracked: true });
        await a.accessories.setExerciseAccessories(e.id, [mine.id]);
        const snap = await a.backup.snapshot();
        expect(snap.accessories).toHaveLength(7);
        expect(snap.workoutSetAccessories).toHaveLength(2);
        expect(snap.exerciseAccessories).toHaveLength(1);
        const b = await make();
        await b.backup.restore(snap);
        expect(await b.backup.snapshot()).toEqual(snap);
        expect((await b.workouts.getById(w.id))!.exercises[0]!.sets[0]!.accessoryIds).toEqual([
          STRAPS,
          mine.id,
        ]);
        expect((await b.accessories.list())[0]?.isVisible).toBe(true);
        expect((await b.exercises.getById(e.id))?.accessoriesChosen).toBe(true);
        // Restoring over existing data replaces the links too.
        await b.backup.restore(await (await make()).backup.snapshot());
        expect((await b.backup.snapshot()).workoutSetAccessories).toEqual([]);
        expect(await b.accessories.list()).toHaveLength(6);
      });

      it('snapshot and restore do not alias accessories', async () => {
        const r = await make();
        const snap = await r.backup.snapshot();
        snap.accessories[0]!.defaultPatterns.push('hinge');
        snap.accessories[0]!.name = 'mutated';
        expect((await r.accessories.list())[0]).toMatchObject({
          name: 'Straps',
          defaultPatterns: ['pull'],
        });
      });
    });

    // -----------------------------------------------------------------------
    describe('backup', () => {
      it('snapshot of a fresh repo has defaults and the seed (when seeded)', async () => {
        const { accessories, ...empty } = await (await make()).backup.snapshot();
        // The 6 catalog accessories always exist, hidden until ticked (S9 §5).
        expect(accessories.map((a) => [a.seedKey, a.name, a.isVisible, a.order])).toEqual([
          ['straps', 'Straps', false, 0],
          ['belt', 'Cinturón', false, 1],
          ['wrist_wraps', 'Muñequeras', false, 2],
          ['knee_sleeves', 'Rodilleras', false, 3],
          ['elbow_sleeves', 'Coderas', false, 4],
          ['chalk', 'Magnesio', false, 5],
        ]);
        expect(empty).toEqual({
          exercises: [],
          routines: [],
          routineWeeks: [],
          routineDays: [],
          plannedExercises: [],
          plannedGroups: [],
          workouts: [],
          workoutExercises: [],
          workoutGroups: [],
          workoutSets: [],
          workoutSetAccessories: [],
          exerciseAccessories: [],
          workoutComments: [],
          settings: DEFAULT_SETTINGS,
        });
        const seeded = await (await make(true)).backup.snapshot();
        expect(seeded.exercises.length).toBeGreaterThan(40);
      });

      it('restore replaces everything and round-trips between repositories', async () => {
        const a = await make();
        const e = await a.exercises.create({ name: 'E', muscleGroup: 'core', equipment: 'cable' });
        const routine = await a.routines.create({ name: 'R' });
        await a.routines.setActive(routine.id);
        const day = await a.routines.addDay(routine.id, { name: 'D' });
        await a.routines.addPlannedExercises(day.id, [
          {
            exerciseId: e.id,
            repsMode: 'perSet',
            plannedSets: [{ reps: '5' }, { reps: '3' }, { reps: 'AMRAP' }],
            restSeconds: 0,
          },
        ]);
        const archivedEx = await a.exercises.create({
          name: 'Hidden',
          muscleGroup: 'back',
          secondaryMuscleGroups: ['biceps'],
          notes: 'cue',
        });
        await a.exercises.archive(archivedEx.id);
        const w = await a.workouts.create({
          ...workoutInput([e.id]),
          routineId: routine.id,
          dayId: day.id,
          exercises: [
            {
              exerciseId: e.id,
              plannedSets: 1,
              plannedReps: '5',
              plannedSetReps: ['5'],
              sets: [{ weightKg: 10 }],
            },
          ],
        });
        await a.workouts.updateWorkoutExercise(w.exercises[0]!.id, { note: 'hoy sin dolor' });
        await a.exercises.setNotes(e.id, 'nota fija');
        await a.settings.update({ unit: 'lb' });
        const snap = await a.backup.snapshot();

        const b = await make(true);
        await b.routines.create({ name: 'will be wiped' });
        await b.settings.update({ restTimerEnabled: false });
        await b.backup.restore(snap);

        expect(await b.backup.snapshot()).toEqual(snap);
        expect((await b.exercises.list()).map((x) => x.id)).toEqual([e.id]);
        expect(await b.exercises.list({ includeArchived: true })).toHaveLength(2);
        expect((await b.routines.list()).map((x) => x.name)).toEqual(['R']);
        expect((await b.routines.getActive())?.days[0]?.exercises[0]).toMatchObject({
          repsMode: 'perSet',
          plannedSets: [{ reps: '5' }, { reps: '3' }, { reps: 'AMRAP' }],
          restSeconds: 0,
        });
        expect(await b.exercises.getById(archivedEx.id)).toEqual(
          await a.exercises.getById(archivedEx.id),
        );
        expect(await b.workouts.getById(w.id)).toEqual(await a.workouts.getById(w.id));
        expect((await b.workouts.getById(w.id))?.exercises[0]?.note).toBe('hoy sin dolor');
        expect((await b.exercises.getById(e.id))?.notes).toBe('nota fija');
        expect(await b.settings.get()).toEqual({ ...DEFAULT_SETTINGS, unit: 'lb' });
      });

      it('restore keeps the repo fully usable afterwards', async () => {
        const a = await make();
        const routine = await a.routines.create({ name: 'R' });
        await a.routines.addDay(routine.id, { name: 'D1' });
        const snap = await a.backup.snapshot();
        const b = await make();
        await b.backup.restore(snap);
        const day = await b.routines.addDay(routine.id, { name: 'D2' });
        expect(day.order).toBe(1);
      });

      it('restoring an empty snapshot wipes all data', async () => {
        const r = await make(true);
        await r.routines.create({ name: 'R' });
        const empty = await (await make()).backup.snapshot();
        await r.backup.restore(empty);
        expect(await r.exercises.list()).toEqual([]);
        expect(await r.routines.list({ includeArchived: true })).toEqual([]);
        expect(await r.settings.get()).toEqual(DEFAULT_SETTINGS);
      });

      it('snapshot and restore do not alias stored state', async () => {
        const r = await make();
        await r.exercises.create({ name: 'E', muscleGroup: 'core' });
        const snap = await r.backup.snapshot();
        snap.exercises[0]!.name = 'mutated';
        expect((await r.exercises.list())[0]?.name).toBe('E');

        const clean = await r.backup.snapshot();
        await r.backup.restore(clean);
        clean.exercises[0]!.name = 'mutated';
        expect((await r.exercises.list())[0]?.name).toBe('E');
      });
    });
  });
}

function workoutInput(exerciseIds: string[]): NewWorkoutInput {
  return {
    kind: 'routine',
    name: 'Día',
    exercises: exerciseIds.map((exerciseId) => ({
      exerciseId,
      plannedSets: 3,
      plannedReps: '10',
      plannedSetReps: ['10', '10', '10'],
      sets: [],
    })),
  };
}
