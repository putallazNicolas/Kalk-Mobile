import { LOCAL_USER_ID } from '../contracts';
import { createSqlJsDriver } from '../testing/sqlJsDriver';
import { withoutV8Columns } from '../testing/v8Columns';
import { LATEST_SCHEMA_VERSION, MIGRATIONS, runMigrations } from './migrations';
import { createSqliteRepositories } from './index';

const NOW = new Date('2026-12-06T12:00:00.000Z');
const clock = () => NOW;

type Driver = Awaited<ReturnType<typeof createSqlJsDriver>>;
type Rows = Record<string, unknown>[];
const version = async (driver: Driver) =>
  (await driver.first<{ user_version: number }>('PRAGMA user_version'))?.user_version;

const PLAN = JSON.stringify([{ reps: '10' }, { reps: '10' }]);
const T = '2026-11-01T09:00:00.000Z';
const owner = [LOCAL_USER_ID, LOCAL_USER_ID];

/**
 * A full v9 database: routines with weeks, days, planned exercises and groups, workouts with
 * sets, accessories, today's notes and fixed notes, digests and the sync state of a phone.
 */
async function buildV9Database(): Promise<Driver> {
  const driver = await createSqlJsDriver();
  await runMigrations(
    driver,
    MIGRATIONS.filter((m) => m.version <= 9),
  );
  const run = (sql: string, params: (string | number | null)[] = []) => driver.run(sql, params);
  for (const [id, name, custom, notes] of [
    ['seed-squat', 'Sentadilla', 0, 'pausa abajo'],
    ['custom-1', 'Mi press', 1, 'Mi nota'],
  ] as const) {
    await run(
      `INSERT INTO exercises ("id","name","muscleGroup","equipment","notes","trackingType","isCustom","createdAt","updatedAt","ownerId","createdBy")
       VALUES (?,?,'chest','barbell',?,'reps',?,?,?,?,?)`,
      [id, name, notes, custom, T, '2026-11-15T09:00:00.000Z', ...owner],
    );
  }
  for (const [id, active, archived] of [
    ['r1', 1, 0],
    ['r2', 0, 1],
  ] as const) {
    await run(
      `INSERT INTO routines ("id","name","isActive","archived","createdAt","updatedAt","ownerId","createdBy","authorId")
       VALUES (?,?,?,?,?,?,?,?,?)`,
      [id, id.toUpperCase(), active, archived, T, T, ...owner, LOCAL_USER_ID],
    );
    await run(`INSERT INTO routine_weeks ("id","routineId","order") VALUES (?,?,0)`, [
      `wk-${id}`,
      id,
    ]);
  }
  for (const [id, routine, order] of [
    ['d1', 'r1', 0],
    ['d2', 'r1', 1],
    ['d3', 'r2', 0],
  ] as const) {
    await run(
      `INSERT INTO routine_days ("id","routineId","weekId","name","order") VALUES (?,?,?,?,?)`,
      [id, routine, `wk-${routine}`, id.toUpperCase(), order],
    );
  }
  await run(
    `INSERT INTO planned_groups ("id","dayId","restBetweenExercisesSeconds","restBetweenRoundsSeconds","createdAt","updatedAt","deletedAt")
     VALUES ('g1','d1',30,90,?,?,NULL)`,
    [T, T],
  );
  for (const [id, day, ex, order, group] of [
    ['p1', 'd1', 'seed-squat', 0, 'g1'],
    ['p2', 'd1', 'custom-1', 1, 'g1'],
    ['p3', 'd2', 'custom-1', 0, null],
  ] as const) {
    await run(
      `INSERT INTO planned_exercises ("id","dayId","exerciseId","groupId","order","repsMode","plannedSets","restSeconds")
       VALUES (?,?,?,?,?,'same',?,90)`,
      [id, day, ex, group, order, PLAN],
    );
  }
  for (const [id, finished] of [
    ['w1', '2026-11-10T11:00:00.000Z'],
    ['w2', null],
  ] as const) {
    await run(
      `INSERT INTO workouts ("id","routineId","dayId","name","kind","startedAt","finishedAt","notes","ownerId","createdBy")
       VALUES (?,'r1','d1','D1','routine','2026-11-10T10:00:00.000Z',?,'buen día',?,?)`,
      [id, finished, ...owner],
    );
  }
  await run(
    `INSERT INTO workout_exercises ("id","workoutId","exerciseId","order","origin","plannedSets","plannedReps","plannedSetReps","restSeconds","skipped","note")
     VALUES ('we1','w1','seed-squat',0,'planned',2,'2 × 10',?,60,0,'pesada')`,
    [JSON.stringify(['10', '10'])],
  );
  await run(
    `INSERT INTO workout_sets ("id","workoutExerciseId","setIndex","source","weightKg","reps","completed","completedAt")
     VALUES ('s1','we1',0,'planned',100,5,1,'2026-11-10T10:10:00.000Z'),
            ('s2','we1',1,'planned',105,3,1,'2026-11-10T10:15:00.000Z')`,
  );
  await run(
    `INSERT INTO accessory ("id","name","seedKey","isCustom","isVisible","order","defaultPatterns","createdAt","updatedAt","ownerId","createdBy")
     VALUES ('acc-mine','Mi banda',NULL,1,1,0,'["pull"]',?,?,?,?)`,
    [T, T, ...owner],
  );
  await run(
    `INSERT INTO workout_set_accessory ("workoutSetId","accessoryId","createdAt") VALUES ('s1','acc-mine',?)`,
    [T],
  );
  await run(
    `INSERT INTO exercise_accessory ("exerciseId","accessoryId","order","updatedAt") VALUES ('seed-squat','acc-mine',0,?)`,
    [T],
  );
  await run(`INSERT INTO settings ("key","value") VALUES ('unit','"lb"')`);
  await run(
    `INSERT INTO workout_digests ("workoutId","digest") VALUES ('w-old','{"version":1,"workoutId":"w-old"}')`,
  );
  return driver;
}

const TABLES = [
  'exercises',
  'routines',
  'routine_weeks',
  'routine_days',
  'planned_groups',
  'planned_exercises',
  'workouts',
  'workout_groups',
  'workout_exercises',
  'workout_sets',
  'settings',
  'accessory',
  'workout_set_accessory',
  'exercise_accessory',
  'workout_digests',
] as const;

const snapshotTables = async (driver: Driver) => {
  const result = {} as Record<(typeof TABLES)[number], Rows>;
  for (const table of TABLES) {
    result[table] = await driver.all<Record<string, unknown>>(
      `SELECT * FROM ${table} ORDER BY rowid`,
    );
  }
  return result;
};

describe('sqlite migration v9 -> v10 with a full v9 database', () => {
  it('is the latest schema version and runs only once', async () => {
    expect(LATEST_SCHEMA_VERSION).toBe(10);
    const driver = await buildV9Database();
    expect(await version(driver)).toBe(9);
    await createSqliteRepositories(driver, { seed: false, now: clock });
    expect(await version(driver)).toBe(10);
    const after = await snapshotTables(driver);
    await createSqliteRepositories(driver, { seed: false, now: clock });
    expect(await snapshotTables(driver)).toEqual(after);
  });

  it('loses nothing: every old value is identical, the new columns are empty', async () => {
    const driver = await buildV9Database();
    const before = await snapshotTables(driver);
    const outboxBefore = await driver.all('SELECT * FROM sync_outbox ORDER BY "entity","id"');
    const stateBefore = await driver.all('SELECT * FROM sync_state');
    await createSqliteRepositories(driver, { seed: false, now: clock });
    const after = await snapshotTables(driver);
    for (const table of TABLES) {
      const rows =
        table === 'exercises' || table === 'routines' ? withoutV8Columns : (r: Rows) => r;
      // routines keep authorId (v8): only the new authorName is dropped
      if (table === 'routines') {
        expect(after.routines.map(({ authorName, ...rest }) => ({ authorName, rest }))).toEqual(
          before.routines.map((r) => ({ authorName: null, rest: r })),
        );
      } else {
        expect(rows(after[table])).toEqual(rows(before[table]));
      }
    }
    expect(await driver.all('SELECT * FROM sync_outbox ORDER BY "entity","id"')).toEqual(
      outboxBefore,
    );
    expect(await driver.all('SELECT * FROM sync_state')).toEqual(stateBefore);
  });

  it('adds exercises.authorId, routines.authorName and workout_comments', async () => {
    const driver = await buildV9Database();
    await createSqliteRepositories(driver, { seed: false, now: clock });
    const columns = async (table: string) =>
      (await driver.all<{ name: string }>(`PRAGMA table_info(${table})`)).map((c) => c.name);
    expect(await columns('exercises')).toContain('authorId');
    expect(await columns('routines')).toEqual(expect.arrayContaining(['authorId', 'authorName']));
    expect(await columns('workout_comments')).toEqual([
      'id',
      'workoutId',
      'authorId',
      'authorName',
      'text',
      'createdAt',
      'updatedAt',
      'readAt',
      'deletedAt',
    ]);
    expect(await driver.all('SELECT * FROM workout_comments')).toEqual([]);
    const triggers = (
      await driver.all<{ name: string }>(
        `SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'workout_comments' ORDER BY name`,
      )
    ).map((t) => t.name);
    expect(triggers).toEqual([
      'sync_workout_comments_ad',
      'sync_workout_comments_ai',
      'sync_workout_comments_au',
    ]);
  });

  it('keeps the old data readable through the repositories, with nobody locked', async () => {
    const driver = await buildV9Database();
    const repos = await createSqliteRepositories(driver, { seed: false, now: clock });
    const routines = await repos.routines.list({ includeArchived: true });
    expect(routines.map((r) => [r.id, r.readOnly])).toEqual([
      ['r1', undefined],
      ['r2', undefined],
    ]);
    const detail = await repos.routines.getById('r1');
    expect(detail?.days).toHaveLength(2);
    expect(detail?.days[0]?.exercises).toHaveLength(2);
    expect((await repos.exercises.getById('custom-1'))?.readOnly).toBeUndefined();
    expect((await repos.workouts.getById('w1'))?.exercises[0]?.sets).toHaveLength(2);
  });
});
