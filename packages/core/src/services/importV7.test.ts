import { EXPORT_FORMAT, EXPORT_VERSION, type ExportPayload, type Repositories } from '../contracts';
import { createInMemoryRepositories } from '../memory';
import { createSqliteRepositories } from '../sqlite';
import { createSqlJsDriver } from '../testing/sqlJsDriver';
import { createDomainServices } from './index';

type Build = (now: () => Date) => Promise<Repositories>;
const BACKENDS: [string, Build][] = [
  ['in-memory', async (now) => createInMemoryRepositories({ now })],
  ['sqlite', async (now) => createSqliteRepositories(await createSqlJsDriver(), { now })],
];
const PAIRS = BACKENDS.flatMap((from) => BACKENDS.map((to) => [from, to] as const));

const viaJson = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function clock() {
  let tick = 0;
  const base = new Date(2026, 11, 6, 8, 0).getTime();
  return () => new Date(base + 60_000 * tick++);
}

/** Two routines, planned exercises, a finished workout with today's notes, fixed notes. */
async function populate(repos: Repositories, now: () => Date) {
  const services = createDomainServices(repos, { now });
  const press = await repos.exercises.create({ name: 'Mi press', muscleGroup: 'chest' });
  const plank = await repos.exercises.create({
    name: 'Mi plancha',
    muscleGroup: 'core',
    trackingType: 'time',
  });
  await repos.exercises.setNotes('seed-squat', 'nota fija de catálogo');
  await repos.exercises.setNotes(press.id, 'nota fija propia');
  const routine = await repos.routines.create({ name: 'R' });
  const day = await repos.routines.addDay(routine.id, { name: 'D' });
  await repos.routines.addPlannedExercises(day.id, [
    { exerciseId: press.id },
    { exerciseId: plank.id },
    { exerciseId: 'seed-squat' },
  ]);
  await repos.routines.setActive(routine.id);
  const w = await services.startWorkoutFromDay(day.id);
  await repos.workouts.updateWorkoutExercise(w.exercises[0]!.id, { note: 'hoy con pausa' });
  await repos.workouts.updateWorkoutExercise(w.exercises[1]!.id, { note: 'aguanté 40 s' });
  for (const we of w.exercises) {
    await services.completeSet(
      we.sets[0]!.id,
      we.plannedSetDurations ? { durationSeconds: 40 } : { weightKg: 60, reps: 8 },
    );
  }
  await services.finishWorkout(w.id);
  return { services, press, plank, day, workoutId: w.id };
}

describe.each(PAIRS)('export / import v7 from %s into %s', ([, from], [, to]) => {
  it('round-trips the fixed notes and the notes of the day through JSON', async () => {
    const nowA = clock();
    const a = await from(nowA);
    const src = await populate(a, nowA);
    const file = viaJson(await src.services.exportAllData());
    expect(file.version).toBe(EXPORT_VERSION);
    expect(file.version).toBe(7);
    expect(file.data.workoutExercises.map((e) => e.note).sort()).toEqual([
      'aguanté 40 s',
      'hoy con pausa',
      undefined,
    ]);
    expect(file.data.exercises.find((e) => e.id === 'seed-squat')?.notes).toBe(
      'nota fija de catálogo',
    );
    // planned notes exported empty
    expect(file.data.plannedExercises).toHaveLength(3);
    for (const p of file.data.plannedExercises) expect('notes' in p).toBe(false);

    const nowB = clock();
    const b = await to(nowB);
    const target = createDomainServices(b, { now: nowB });
    const result = await target.importAllData(file);
    expect(result.skipped).toBeUndefined();
    expect(viaJson(await target.exportAllData({}))).toEqual({
      ...file,
      exportedAt: expect.any(String) as string,
    });
    const w = (await b.workouts.getById(src.workoutId))!;
    expect(w.exercises.map((e) => e.note)).toEqual(['hoy con pausa', 'aguanté 40 s', undefined]);
    expect((await b.exercises.getById(src.press.id))?.notes).toBe('nota fija propia');
    expect((await target.getPreviousPerformance(src.plank.id))?.note).toBe('aguanté 40 s');
  });
});

describe.each(BACKENDS)('import of a v6 file with planned notes into %s', (_name, build) => {
  /** The v6 file as the previous app wrote it: planned notes in the plan, no `note` anywhere. */
  async function v6File(): Promise<ExportPayload> {
    const nowA = clock();
    const a = await createInMemoryRepositories({ now: nowA });
    const src = await populate(a, nowA);
    const file = viaJson(await src.services.exportAllData());
    const t = '2026-11-01T09:00:00.000Z';
    // R0 is older than the exported routine, so its notes go first
    file.data.routines.push({
      id: 'r0',
      name: 'Vieja',
      isActive: false,
      archived: false,
      createdAt: t,
      updatedAt: t,
      ownerId: 'local-user',
      createdBy: 'local-user',
    });
    file.data.routineDays.push({ id: 'd0', routineId: 'r0', name: 'Vieja D', order: 0 });
    const planned = (
      id: string,
      dayId: string,
      exerciseId: string,
      order: number,
      notes: string,
      timed = false,
    ) => ({
      id,
      dayId,
      exerciseId,
      order,
      repsMode: 'same' as const,
      plannedSets: [timed ? { reps: '', durationSeconds: 30 } : { reps: '10' }],
      notes,
    });
    for (const p of file.data.plannedExercises) {
      if (p.exerciseId === src.press.id) Object.assign(p, { notes: 'Agarre medio' });
      if (p.exerciseId === 'seed-squat') Object.assign(p, { notes: 'Bajar lento' });
    }
    file.data.plannedExercises.push(
      planned('q1', 'd0', src.press.id, 0, '  Agarre ancho  '),
      planned('q2', 'd0', 'seed-squat', 1, 'nota fija de catálogo'),
      planned('q3', 'd0', src.plank.id, 2, 'Sin apoyar rodillas', true),
    );
    for (const we of file.data.workoutExercises) delete (we as { note?: string }).note;
    return { ...file, version: 6 };
  }

  it('merges planned notes into the fixed notes (mergeFixedNotes) and empties them', async () => {
    const file = await v6File();
    const before = JSON.stringify(file);
    const now = clock();
    const repos = await build(now);
    const services = createDomainServices(repos, { now });
    const result = await services.importAllData(file);
    expect(result.skipped).toBeUndefined();
    expect(JSON.stringify(file)).toBe(before); // input not mutated

    const notes = async (id: string) => (await repos.exercises.getById(id))?.notes;
    const exercises = await repos.exercises.list({ customOnly: true });
    const press = exercises.find((e) => e.name === 'Mi press')!;
    const plank = exercises.find((e) => e.name === 'Mi plancha')!;
    // old routine first; the existing fixed note comes first; repeated text only once
    expect(await notes(press.id)).toBe('nota fija propia\nAgarre ancho\nAgarre medio');
    expect(await notes('seed-squat')).toBe('nota fija de catálogo\nBajar lento');
    expect(await notes(plank.id)).toBe('Sin apoyar rodillas');

    const exported = await services.exportAllData();
    expect(exported.version).toBe(7);
    for (const p of exported.data.plannedExercises) expect('notes' in p).toBe(false);
    for (const d of ['d0', ...exported.data.routineDays.map((x) => x.id)]) {
      for (const p of (await repos.routines.getDay(d))?.exercises ?? []) {
        expect('notes' in p).toBe(false);
      }
    }
    // nothing else changes: the workout and its sets come in as they were
    const w = (await repos.workouts.listFinished({}))[0]!;
    expect((await repos.workouts.getById(w.id))!.exercises.every((e) => !('note' in e))).toBe(true);
  });

  it('older files (v1-v5) go through the same merge', async () => {
    const t = '2026-01-01T10:00:00.000Z';
    const owner = { ownerId: 'local-user', createdBy: 'local-user' };
    const file = {
      format: EXPORT_FORMAT,
      version: 1,
      exportedAt: t,
      data: {
        exercises: [
          { id: 'e1', name: 'Curl', muscleGroup: 'biceps', isCustom: true, createdAt: t, ...owner },
        ],
        routines: [
          {
            id: 'r1',
            name: 'R',
            isActive: true,
            archived: false,
            createdAt: t,
            updatedAt: t,
            ...owner,
          },
        ],
        routineDays: [{ id: 'd1', routineId: 'r1', name: 'D', order: 0 }],
        plannedExercises: [
          { id: 'p1', dayId: 'd1', exerciseId: 'e1', order: 0, sets: 3, reps: '10', notes: 'uno' },
          { id: 'p2', dayId: 'd1', exerciseId: 'e1', order: 1, sets: 3, reps: '10', notes: 'dos' },
        ],
        workouts: [],
        workoutExercises: [],
        workoutSets: [],
        settings: {},
      },
    };
    const repos = await build(clock());
    const services = createDomainServices(repos, { now: clock() });
    const result = await services.importAllData(file);
    expect(result.skipped).toBeUndefined();
    expect((await repos.exercises.getById('e1'))?.notes).toBe('uno\ndos');
    expect((await repos.routines.getDay('d1'))!.exercises.every((p) => !('notes' in p))).toBe(true);
  });

  it('a v7 file never brings planned notes back', async () => {
    const file = viaJson(
      await (async () => {
        const now = clock();
        const repos = await createInMemoryRepositories({ now });
        const src = await populate(repos, now);
        return src.services.exportAllData();
      })(),
    );
    for (const p of file.data.plannedExercises) Object.assign(p, { notes: 'colada' });
    const repos = await build(clock());
    await createDomainServices(repos, { now: clock() }).importAllData(file);
    const exported = await createDomainServices(repos, { now: clock() }).exportAllData();
    for (const p of exported.data.plannedExercises) expect('notes' in p).toBe(false);
  });
});
