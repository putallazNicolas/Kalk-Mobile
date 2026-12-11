import { createDomainServices } from '../services';
import { createSqlJsDriver } from '../testing/sqlJsDriver';
import { LATEST_SCHEMA_VERSION, MIGRATIONS, runMigrations } from './migrations';
import { withoutV8Columns, withoutV9Columns } from '../testing/v8Columns';
import { createSqliteRepositories } from './index';

const NOW = new Date('2026-11-29T12:00:00.000Z');
const clock = () => NOW;

type Driver = Awaited<ReturnType<typeof createSqlJsDriver>>;
const version = async (driver: Driver) =>
  (await driver.first<{ user_version: number }>('PRAGMA user_version'))?.user_version;

/**
 * A database exactly as the PREVIOUS app version (schema v4) left it: a routine with two planned
 * exercises, a finished workout with a plan snapshot and sets, one in progress, and settings.
 */
async function buildV4Database(): Promise<Driver> {
  const driver = await createSqlJsDriver();
  await runMigrations(
    driver,
    MIGRATIONS.filter((m) => m.version <= 4),
  );
  expect(await version(driver)).toBe(4);
  const t = '2026-11-01T09:00:00.000Z';
  const owner = ['local-user', 'local-user'];
  for (const [id, name, tracking] of [
    ['e1', 'Press banca', 'reps'],
    ['e2', 'Plancha', 'time'],
  ] as const) {
    await driver.run(
      `INSERT INTO exercises ("id","name","muscleGroup","equipment","trackingType","isCustom","createdAt","updatedAt","ownerId","createdBy")
       VALUES (?,?,'chest','barbell',?,1,?,?,?,?)`,
      [id, name, tracking, t, t, ...owner],
    );
  }
  await driver.run(
    `INSERT INTO routines ("id","name","isActive","archived","createdAt","updatedAt","ownerId","createdBy")
     VALUES ('r1','Rutina',1,0,?,?,?,?)`,
    [t, t, ...owner],
  );
  await driver.run(
    `INSERT INTO routine_days ("id","routineId","name","order") VALUES ('d1','r1','Día A',0)`,
  );
  await driver.run(
    `INSERT INTO planned_exercises ("id","dayId","exerciseId","order","repsMode","plannedSets","restSeconds","notes")
     VALUES ('p1','d1','e1',0,'same',?,90,'nota'), ('p2','d1','e2',1,'same',?,NULL,NULL)`,
    [
      JSON.stringify([{ reps: '10' }, { reps: '10' }]),
      JSON.stringify([{ reps: '', durationSeconds: 45 }]),
    ],
  );
  const snapshot = JSON.stringify([
    { plannedExerciseId: 'p1', exerciseId: 'e1', order: 0, sets: 2 },
    { plannedExerciseId: 'p2', exerciseId: 'e2', order: 1, sets: 1 },
  ]);
  const insertWorkout = (id: string, start: string, end: string | null) =>
    driver.run(
      `INSERT INTO workouts ("id","routineId","dayId","name","kind","startedAt","finishedAt","planSnapshot","ownerId","createdBy")
       VALUES (?,'r1','d1','Día A','routine',?,?,?,?,?)`,
      [id, start, end, snapshot, ...owner],
    );
  await insertWorkout('w1', '2026-11-10T10:00:00.000Z', '2026-11-10T11:00:00.000Z');
  await insertWorkout('w2', '2026-11-28T10:00:00.000Z', null);
  for (const [id, workout, ex, order] of [
    ['we1', 'w1', 'e1', 0],
    ['we2', 'w1', 'e2', 1],
    ['we3', 'w2', 'e1', 0],
  ] as const) {
    await driver.run(
      `INSERT INTO workout_exercises ("id","workoutId","exerciseId","order","origin","plannedExerciseId","plannedSets","plannedReps","plannedSetReps","plannedSetDurations","restSeconds","skipped")
       VALUES (?,?,?,?,'planned',?,2,'2 × 10',?,NULL,60,0)`,
      [id, workout, ex, order, order === 0 ? 'p1' : 'p2', JSON.stringify(['10', '10'])],
    );
  }
  await driver.run(
    `INSERT INTO workout_sets ("id","workoutExerciseId","setIndex","source","weightKg","reps","durationSeconds","completed","completedAt")
     VALUES ('s1','we1',0,'planned',60,10,NULL,1,'2026-11-10T10:10:00.000Z'),
            ('s2','we1',1,'planned',60,8,NULL,1,'2026-11-10T10:15:00.000Z'),
            ('s3','we2',0,'planned',NULL,NULL,45,1,'2026-11-10T10:20:00.000Z'),
            ('s4','we3',0,'planned',62.5,NULL,NULL,0,NULL)`,
  );
  await driver.run(`INSERT INTO settings ("key","value") VALUES ('unit','"lb"')`);
  return driver;
}

const TABLES = [
  'exercises',
  'routines',
  'routine_days',
  'planned_exercises',
  'workouts',
  'workout_exercises',
  'workout_sets',
  'settings',
] as const;
type Rows = Record<string, unknown>[];

const snapshotTables = async (driver: Driver) => {
  const result = {} as Record<(typeof TABLES)[number], Rows>;
  for (const table of TABLES) {
    result[table] = await driver.all<Record<string, unknown>>(
      `SELECT * FROM ${table} ORDER BY rowid`,
    );
  }
  return result;
};

describe('sqlite migration v4 -> v5 with real v4 data', () => {
  it('is the latest schema version and runs only once', async () => {
    expect(LATEST_SCHEMA_VERSION).toBe(10);
    const driver = await buildV4Database();
    await createSqliteRepositories(driver, { seed: false, now: clock });
    expect(await version(driver)).toBe(10);
    const before = await snapshotTables(driver);
    await createSqliteRepositories(driver, { seed: false, now: clock });
    expect(await snapshotTables(driver)).toEqual(before);
  });

  it('creates the two group tables, empty, and nothing else changes', async () => {
    const driver = await buildV4Database();
    await createSqliteRepositories(driver, { seed: false, now: clock });
    expect(await driver.all('SELECT * FROM planned_groups')).toEqual([]);
    expect(await driver.all('SELECT * FROM workout_groups')).toEqual([]);
  });

  it('keeps every stored value: old columns identical, the new ones empty', async () => {
    const driver = await buildV4Database();
    const before = await snapshotTables(driver);
    await createSqliteRepositories(driver, { seed: false, now: clock });
    const after = await snapshotTables(driver);

    expect(withoutV8Columns(after.exercises)).toEqual(
      before.exercises.map((row) => ({
        ...row,
        movementPattern: 'isolation',
        accessoriesChosen: null,
        notes: row.id === 'e1' ? 'nota' : row.notes, // v7: merged from the planned note
      })), // v6
    );
    expect(withoutV8Columns(after.routines)).toEqual(before.routines);
    expect(withoutV8Columns(after.routine_days)).toEqual(before.routine_days);
    expect(after.workout_sets).toEqual(before.workout_sets);
    expect(after.settings).toEqual(before.settings);
    expect(after.planned_exercises).toEqual(
      before.planned_exercises.map((row) => ({ ...row, groupId: null, notes: null })),
    );
    expect(withoutV9Columns(after.workouts)).toEqual(
      before.workouts.map((row) => ({
        ...row,
        planGroupsSnapshot: null,
        accessoriesTracked: null,
      })),
    );
    expect(after.workout_exercises).toEqual(
      before.workout_exercises.map((row) => ({ ...row, groupId: null, note: null })),
    );
  });

  it('reads old data through the repositories exactly as before: nothing is grouped', async () => {
    const driver = await buildV4Database();
    const repos = await createSqliteRepositories(driver, { seed: false, now: clock });
    const day = (await repos.routines.getDay('d1'))!;
    expect(day.groups).toEqual([]);
    expect(day.exercises.map((e) => [e.id, e.order, e.restSeconds])).toEqual([
      ['p1', 0, 90],
      ['p2', 1, undefined],
    ]);
    for (const e of day.exercises) expect('groupId' in e).toBe(false);

    const w1 = (await repos.workouts.getById('w1'))!;
    expect(w1.groups).toEqual([]);
    expect('planGroupsSnapshot' in w1).toBe(false);
    expect(w1.planSnapshot).toHaveLength(2);
    expect(
      w1.exercises.map((e) => [e.id, e.sets.map((s) => [s.weightKg, s.reps, s.completed])]),
    ).toEqual([
      [
        'we1',
        [
          [60, 10, true],
          [60, 8, true],
        ],
      ],
      ['we2', [[undefined, undefined, true]]],
    ]);
    for (const e of w1.exercises) expect('groupId' in e).toBe(false);
    expect((await repos.workouts.getInProgress())?.id).toBe('w2');
    expect((await repos.settings.get()).unit).toBe('lb');
  });

  it('exports the old data as a v5 file without groups and imports it back', async () => {
    const repos = await createSqliteRepositories(await buildV4Database(), {
      seed: false,
      now: clock,
    });
    const services = createDomainServices(repos, { now: clock });
    const payload = await services.exportAllData();
    expect(payload.version).toBe(9);
    expect(payload.data.plannedGroups).toEqual([]);
    expect(payload.data.workoutGroups).toEqual([]);
    expect(payload.data.workouts.map((w) => w.id).sort()).toEqual(['w1', 'w2']);
    const result = await services.importAllData(JSON.parse(JSON.stringify(payload)));
    expect(result.skipped).toBeUndefined();
    expect((await repos.routines.getDay('d1'))?.exercises).toHaveLength(2);
  });

  it('plans and trains a group on top of the migrated data', async () => {
    const repos = await createSqliteRepositories(await buildV4Database(), {
      seed: false,
      now: clock,
    });
    const group = await repos.routines.createPlannedGroup('d1', ['p1', 'p2']);
    const day = (await repos.routines.getDay('d1'))!;
    expect(day.groups.map((g) => g.id)).toEqual([group.id]);
    expect(day.exercises.map((e) => e.groupId)).toEqual([group.id, group.id]);
    // the workout in progress was made before groups and stays ungrouped
    expect((await repos.workouts.getById('w2'))?.groups).toEqual([]);
    const services = createDomainServices(repos, { now: clock });
    await repos.workouts.discard('w2');
    const started = await services.startWorkoutFromDay('d1');
    expect(started.groups).toHaveLength(1);
    expect(started.groups[0]).toMatchObject({ plannedGroupId: group.id });
    expect(started.planGroupsSnapshot).toHaveLength(1);
  });
});
