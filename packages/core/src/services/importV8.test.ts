import { EXPORT_FORMAT, EXPORT_VERSION, type ExportPayload, type Repositories } from '../contracts';
import { createInMemoryRepositories } from '../memory';
import { createSqliteRepositories } from '../sqlite';
import { createSqlJsDriver } from '../testing/sqlJsDriver';
import type { WeeksSnapshot } from '../weeks';
import { createDomainServices } from './index';
import { migrateExportPayload, migrateExportV7ToV8 } from './exportMigrations';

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

type File = Omit<ExportPayload, 'data'> & { data: WeeksSnapshot };

/** Two routines with two and one days. */
async function populate(repos: Repositories) {
  const r1 = await repos.routines.create({ name: 'R1' });
  const d1 = await repos.routines.addDay(r1.id, { name: 'D1' });
  const d2 = await repos.routines.addDay(r1.id, { name: 'D2' });
  const r2 = await repos.routines.create({ name: 'R2' });
  const d3 = await repos.routines.addDay(r2.id, { name: 'D3' });
  await repos.routines.setActive(r1.id);
  return { r1, r2, days: [d1, d2, d3] };
}

describe.each(PAIRS)('export / import v8 from %s into %s', ([, from], [, to]) => {
  it('round-trips weeks and authors through JSON, without any sync bookkeeping', async () => {
    const nowA = clock();
    const a = await from(nowA);
    const src = await populate(a);
    const services = createDomainServices(a, { now: nowA });
    const file = viaJson(await services.exportAllData()) as File;
    expect(file.version).toBe(EXPORT_VERSION);
    expect(file.data.routineWeeks).toHaveLength(2);
    expect(file.data.routines.map((r) => r.authorId)).toEqual(['local-user', 'local-user']);
    for (const day of file.data.routineDays) {
      const week = file.data.routineWeeks?.find((w) => w.id === day.weekId);
      expect(week?.routineId).toBe(day.routineId);
    }
    expect(Object.keys(file.data).filter((k) => /sync|outbox/i.test(k))).toEqual([]);

    const nowB = clock();
    const b = await to(nowB);
    const result = await createDomainServices(b, { now: nowB }).importAllData(file);
    expect(result.routines).toBe(2);
    const back = (await b.backup.snapshot()) as WeeksSnapshot;
    expect(back.routineWeeks).toEqual(file.data.routineWeeks);
    expect(back.routineDays).toEqual(file.data.routineDays);
    expect(back.routines.map((r) => r.authorId)).toEqual(['local-user', 'local-user']);
    expect((await b.routines.getById(src.r1.id))?.days.map((d) => d.weekId)).toEqual(
      file.data.routineDays.filter((d) => d.routineId === src.r1.id).map((d) => d.weekId),
    );
  });

  it('imports a file from before weeks: one week per routine, days point to it, author = owner', async () => {
    const nowA = clock();
    const a = await from(nowA);
    const src = await populate(a);
    const file = viaJson(await createDomainServices(a, { now: nowA }).exportAllData()) as File;
    // what a v7 file looked like
    const old = viaJson(file) as unknown as {
      version: number;
      data: Record<string, Record<string, unknown>[]>;
    };
    old.version = 7;
    delete old.data.routineWeeks;
    old.data.routineDays = old.data.routineDays!.map(({ weekId: _w, ...rest }) => rest);
    old.data.routines = old.data.routines!.map(({ authorId: _a, ...rest }) => rest);
    // a v7 file carries an owner other than the local one: the author follows it
    old.data.routines[0]!.ownerId = 'someone';

    const nowB = clock();
    const b = await to(nowB);
    await createDomainServices(b, { now: nowB }).importAllData(old);
    const back = (await b.backup.snapshot()) as WeeksSnapshot;
    expect(back.routineWeeks).toHaveLength(2);
    expect(new Set(back.routineWeeks?.map((w) => w.routineId))).toEqual(
      new Set([src.r1.id, src.r2.id]),
    );
    expect(back.routineWeeks?.map((w) => w.order)).toEqual([0, 0]);
    for (const day of back.routineDays) {
      const week = back.routineWeeks?.find((w) => w.id === day.weekId);
      expect(week?.routineId).toBe(day.routineId);
    }
    const authors = new Map(back.routines.map((r) => [r.id, [r.ownerId, r.authorId]]));
    expect(authors.get(src.r1.id)).toEqual(['someone', 'someone']);
    expect(authors.get(src.r2.id)).toEqual(['local-user', 'local-user']);
    // creating a day afterwards uses that week
    const day = await b.routines.addDay(src.r2.id, { name: 'Nuevo' });
    expect(day.weekId).toBe(back.routineWeeks?.find((w) => w.routineId === src.r2.id)?.id);
  });

  it('repairs a day whose week belongs to another routine or does not exist', async () => {
    const nowA = clock();
    const a = await from(nowA);
    const src = await populate(a);
    const file = viaJson(await createDomainServices(a, { now: nowA }).exportAllData()) as File;
    const weeks = file.data.routineWeeks ?? [];
    const otherWeek = weeks.find((w) => w.routineId === src.r2.id)!;
    const days = file.data.routineDays;
    days[0]!.weekId = otherWeek.id; // a day of R1 pointing to R2's week
    days[1]!.weekId = 'missing';
    const nowB = clock();
    const b = await to(nowB);
    await createDomainServices(b, { now: nowB }).importAllData(file);
    const back = (await b.backup.snapshot()) as WeeksSnapshot;
    const r1Week = back.routineWeeks?.find((w) => w.routineId === src.r1.id)?.id;
    expect(back.routineDays.filter((d) => d.routineId === src.r1.id).map((d) => d.weekId)).toEqual([
      r1Week,
      r1Week,
    ]);
  });
});

describe('export migration v7 -> v8', () => {
  it('adds an empty weeks table (the importer fills it) and accepts older versions in a row', () => {
    const v7 = {
      format: EXPORT_FORMAT,
      version: 7,
      exportedAt: '2026-12-06T00:00:00.000Z',
      data: { routines: [] },
    };
    expect(migrateExportV7ToV8(v7)).toEqual({ ...v7, data: { routineWeeks: [], routines: [] } });
    expect(migrateExportPayload(v7, { 7: migrateExportV7ToV8 }, 8)).toEqual({
      ...v7,
      version: 8,
      data: { routineWeeks: [], routines: [] },
    });
  });
});
