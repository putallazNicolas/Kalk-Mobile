import { EXPORT_FORMAT, EXPORT_VERSION, type ExportPayload, type Repositories } from '../contracts';
import { createInMemoryRepositories } from '../memory';
import { createSqliteRepositories } from '../sqlite';
import { createSqlJsDriver } from '../testing/sqlJsDriver';
import type { WeeksSnapshot } from '../weeks';
import { createDomainServices } from './index';
import { migrateExportPayload, migrateExportV8ToV9 } from './exportMigrations';

type Build = (now: () => Date) => Promise<Repositories>;
const BACKENDS: [string, Build][] = [
  ['in-memory', async (now) => createInMemoryRepositories({ now })],
  ['sqlite', async (now) => createSqliteRepositories(await createSqlJsDriver(), { now })],
];
const PAIRS = BACKENDS.flatMap((from) => BACKENDS.map((to) => [from, to] as const));

const viaJson = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const now = () => new Date('2026-12-10T09:00:00.000Z');
const COACH = 'coach-1';

type File = Omit<ExportPayload, 'data'> & { data: WeeksSnapshot };

/** An assigned program, a coach's exercise, and a comment on a workout. */
async function populate(repos: Repositories) {
  const coachEx = await repos.exercises.create({ name: 'Del profe', muscleGroup: 'back' });
  const routine = await repos.routines.create({ name: 'Programa' });
  const day = await repos.routines.addDay(routine.id, { name: 'Día 1' });
  await repos.routines.addPlannedExercises(day.id, [{ exerciseId: coachEx.id }]);
  const snapshot = await repos.backup.snapshot();
  await repos.backup.restore({
    ...snapshot,
    routines: snapshot.routines.map((r) =>
      r.id === routine.id ? { ...r, authorId: COACH, authorName: 'Lucía' } : r,
    ),
    exercises: snapshot.exercises.map((e) => (e.id === coachEx.id ? { ...e, authorId: COACH } : e)),
  });
  await repos.comments.upsertFromSync({
    id: 'c1',
    workoutId: 'w1',
    authorId: COACH,
    authorName: 'Lucía',
    text: 'Muy bien',
    createdAt: '2026-12-05T10:00:00.000Z',
    updatedAt: '2026-12-05T10:00:00.000Z',
    readAt: '2026-12-06T10:00:00.000Z',
  });
  return { routine, coachEx };
}

describe.each(PAIRS)('export / import v9 from %s into %s', ([, from], [, to]) => {
  it('round-trips comments, authorName and the coach exercise through JSON', async () => {
    const a = await from(now);
    const src = await populate(a);
    const file = viaJson(await createDomainServices(a, { now }).exportAllData()) as File;
    expect(file.version).toBe(EXPORT_VERSION);
    expect(file.version).toBe(9);
    expect(file.data.workoutComments).toHaveLength(1);
    expect(file.data.routines.find((r) => r.id === src.routine.id)).toMatchObject({
      authorId: COACH,
      authorName: 'Lucía',
    });
    // `readOnly` is derived on read: it never reaches the file
    expect(JSON.stringify(file)).not.toContain('readOnly');

    const b = await to(now);
    await createDomainServices(b, { now }).importAllData(file);
    const back = (await b.backup.snapshot()) as WeeksSnapshot;
    expect(back.workoutComments).toEqual(file.data.workoutComments);
    expect(back.routines.find((r) => r.id === src.routine.id)).toMatchObject({
      authorId: COACH,
      authorName: 'Lucía',
    });
    expect(back.exercises.find((e) => e.id === src.coachEx.id)?.authorId).toBe(COACH);
    expect((await b.routines.getById(src.routine.id))?.readOnly).toBe(true);
    expect((await b.exercises.getById(src.coachEx.id))?.readOnly).toBe(true);
    expect((await b.comments.listByWorkout('w1'))[0]?.readAt).toBe('2026-12-06T10:00:00.000Z');
  });
});

describe('older export files', () => {
  it('a v8 file (the last one before comments) imports with no comments', async () => {
    const a = await createInMemoryRepositories({ now });
    await a.routines.create({ name: 'Vieja' });
    const current = viaJson(await createDomainServices(a, { now }).exportAllData()) as File;
    const data: Record<string, unknown> = { ...current.data };
    delete data.workoutComments;
    const v8 = { format: EXPORT_FORMAT, version: 8, exportedAt: current.exportedAt, data };

    expect(migrateExportV8ToV9(v8)).toEqual({ ...v8, data: { workoutComments: [], ...data } });
    expect(migrateExportPayload(v8).version).toBe(9);

    for (const [, build] of BACKENDS) {
      const target = await build(now);
      const result = await createDomainServices(target, { now }).importAllData(v8);
      expect(result.routines).toBe(1);
      expect((await target.backup.snapshot()).workoutComments ?? []).toEqual([]);
      const routine = (await target.routines.list())[0];
      expect(routine).toMatchObject({ name: 'Vieja', authorId: 'local-user' });
      expect(routine?.readOnly).toBeUndefined();
    }
  });
});
