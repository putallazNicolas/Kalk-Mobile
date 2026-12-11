import { createDomainServices } from '../services';
import { createSqlJsDriver } from '../testing/sqlJsDriver';
import { LATEST_SCHEMA_VERSION, MIGRATIONS, runMigrations } from './migrations';
import { withoutV8Columns, withoutV9Columns } from '../testing/v8Columns';
import { createSqliteRepositories } from './index';

const NOW = new Date('2026-12-02T12:00:00.000Z');
const clock = () => NOW;

type Driver = Awaited<ReturnType<typeof createSqlJsDriver>>;
const version = async (driver: Driver) =>
  (await driver.first<{ user_version: number }>('PRAGMA user_version'))?.user_version;

/**
 * A database exactly as the PREVIOUS app version (schema v5) left it: catalog exercises (squat,
 * bench press, a plank) and a custom one, a group, a finished workout with sets, a deleted one,
 * one in progress, and settings.
 */
async function buildV5Database(): Promise<Driver> {
  const driver = await createSqlJsDriver();
  await runMigrations(
    driver,
    MIGRATIONS.filter((m) => m.version <= 5),
  );
  expect(await version(driver)).toBe(5);
  const t = '2026-11-01T09:00:00.000Z';
  const owner = ['local-user', 'local-user'];
  for (const [id, name, custom, tracking] of [
    ['seed-squat', 'Sentadilla', 0, 'reps'],
    ['seed-bench-press', 'Press banca', 0, 'reps'],
    ['seed-plank', 'Plancha', 0, 'time'],
    ['custom-1', 'Mi press', 1, 'reps'],
  ] as const) {
    await driver.run(
      `INSERT INTO exercises ("id","name","muscleGroup","equipment","trackingType","isCustom","createdAt","updatedAt","ownerId","createdBy")
       VALUES (?,?,'chest','barbell',?,?,?,?,?,?)`,
      [id, name, tracking, custom, t, t, ...owner],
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
    `INSERT INTO planned_groups ("id","dayId","restBetweenExercisesSeconds","restBetweenRoundsSeconds","createdAt","updatedAt")
     VALUES ('pg1','d1',30,90,?,?)`,
    [t, t],
  );
  await driver.run(
    `INSERT INTO planned_exercises ("id","dayId","exerciseId","groupId","order","repsMode","plannedSets","restSeconds","notes")
     VALUES ('p1','d1','seed-squat','pg1',0,'same',?,90,'nota'), ('p2','d1','seed-bench-press','pg1',1,'same',?,NULL,NULL)`,
    [JSON.stringify([{ reps: '10' }, { reps: '10' }]), JSON.stringify([{ reps: '8' }])],
  );
  const insertWorkout = (id: string, start: string, end: string | null, deleted: string | null) =>
    driver.run(
      `INSERT INTO workouts ("id","routineId","dayId","name","kind","startedAt","finishedAt","deletedAt","ownerId","createdBy")
       VALUES (?,'r1','d1','Día A','routine',?,?,?,?,?)`,
      [id, start, end, deleted, ...owner],
    );
  await insertWorkout('w1', '2026-11-10T10:00:00.000Z', '2026-11-10T11:00:00.000Z', null);
  await insertWorkout(
    'w0',
    '2026-11-05T10:00:00.000Z',
    '2026-11-05T11:00:00.000Z',
    '2026-11-06T09:00:00.000Z',
  );
  await insertWorkout('w2', '2026-11-28T10:00:00.000Z', null, null);
  for (const [id, workout, ex, order] of [
    ['we1', 'w1', 'seed-squat', 0],
    ['we2', 'w1', 'seed-plank', 1],
    ['we3', 'w2', 'seed-squat', 0],
  ] as const) {
    await driver.run(
      `INSERT INTO workout_exercises ("id","workoutId","exerciseId","order","origin","plannedExerciseId","plannedSets","plannedReps","plannedSetReps","plannedSetDurations","restSeconds","skipped")
       VALUES (?,?,?,?,'planned',NULL,2,'2 × 10',?,NULL,60,0)`,
      [id, workout, ex, order, JSON.stringify(['10', '10'])],
    );
  }
  await driver.run(
    `INSERT INTO workout_sets ("id","workoutExerciseId","setIndex","source","weightKg","reps","durationSeconds","completed","completedAt")
     VALUES ('s1','we1',0,'planned',100,5,NULL,1,'2026-11-10T10:10:00.000Z'),
            ('s2','we1',1,'planned',105,3,NULL,1,'2026-11-10T10:15:00.000Z'),
            ('s3','we2',0,'planned',NULL,NULL,45,1,'2026-11-10T10:20:00.000Z'),
            ('s4','we3',0,'planned',102.5,NULL,NULL,0,NULL)`,
  );
  await driver.run(
    `INSERT INTO settings ("key","value") VALUES ('unit','"lb"'), ('restTimerEnabled','false')`,
  );
  return driver;
}

const TABLES = [
  'routines',
  'routine_days',
  'planned_groups',
  'planned_exercises',
  'workouts',
  'workout_exercises',
  'workout_sets',
  'settings',
] as const;
type Rows = Record<string, unknown>[];

const snapshotTables = async (driver: Driver) => {
  const result = {} as Record<(typeof TABLES)[number] | 'exercises', Rows>;
  for (const table of [...TABLES, 'exercises'] as const) {
    result[table] = await driver.all<Record<string, unknown>>(
      `SELECT * FROM ${table} ORDER BY rowid`,
    );
  }
  return result;
};

describe('sqlite migration v5 -> v6 with real v5 data', () => {
  it('is the latest schema version and runs only once', async () => {
    expect(LATEST_SCHEMA_VERSION).toBe(10);
    const driver = await buildV5Database();
    await createSqliteRepositories(driver, { seed: false, now: clock });
    expect(await version(driver)).toBe(10);
    const before = await snapshotTables(driver);
    const accessories = await driver.all('SELECT * FROM accessory ORDER BY "order"');
    await createSqliteRepositories(driver, { seed: false, now: clock });
    expect(await snapshotTables(driver)).toEqual(before);
    expect(await driver.all('SELECT * FROM accessory ORDER BY "order"')).toEqual(accessories);
  });

  it('seeds the 6 catalog accessories, hidden, with stable ids, seedKeys and patterns', async () => {
    const driver = await buildV5Database();
    const repos = await createSqliteRepositories(driver, { seed: false, now: clock });
    const list = await repos.accessories.list();
    expect(list.map((a) => [a.id, a.seedKey, a.name, a.isCustom, a.isVisible, a.order])).toEqual([
      ['seed-accessory-straps', 'straps', 'Straps', false, false, 0],
      ['seed-accessory-belt', 'belt', 'Cinturón', false, false, 1],
      ['seed-accessory-wrist_wraps', 'wrist_wraps', 'Muñequeras', false, false, 2],
      ['seed-accessory-knee_sleeves', 'knee_sleeves', 'Rodilleras', false, false, 3],
      ['seed-accessory-elbow_sleeves', 'elbow_sleeves', 'Coderas', false, false, 4],
      ['seed-accessory-chalk', 'chalk', 'Magnesio', false, false, 5],
    ]);
    expect(list.map((a) => a.defaultPatterns)).toEqual([
      ['pull'],
      ['squat', 'hinge'],
      ['push_upper'],
      ['push_lower'],
      ['push_upper'],
      ['pull'],
    ]);
    expect(await driver.all('SELECT * FROM workout_set_accessory')).toEqual([]);
    expect(await driver.all('SELECT * FROM exercise_accessory')).toEqual([]);
  });

  it('fills movementPattern for the catalog and leaves custom exercises "isolation"', async () => {
    const repos = await createSqliteRepositories(await buildV5Database(), {
      seed: false,
      now: clock,
    });
    const pattern = async (id: string) => (await repos.exercises.getById(id))?.movementPattern;
    expect(await pattern('seed-squat')).toBe('squat');
    expect(await pattern('seed-bench-press')).toBe('push_upper');
    expect(await pattern('seed-plank')).toBe('isolation');
    expect(await pattern('custom-1')).toBe('isolation');
    expect((await repos.exercises.getById('seed-squat'))?.accessoriesChosen).toBeUndefined();
  });

  it('keeps every stored value: old columns identical, the new ones empty', async () => {
    const driver = await buildV5Database();
    const before = await snapshotTables(driver);
    await createSqliteRepositories(driver, { seed: false, now: clock });
    const after = await snapshotTables(driver);

    expect(withoutV8Columns(after.routines)).toEqual(before.routines);
    expect(withoutV8Columns(after.routine_days)).toEqual(before.routine_days);
    expect(after.planned_groups).toEqual(before.planned_groups);
    expect(after.planned_exercises).toEqual(
      before.planned_exercises.map((r) => ({ ...r, notes: null })),
    ); // v7
    expect(after.workout_exercises).toEqual(
      before.workout_exercises.map((r) => ({ ...r, note: null })),
    ); // v7
    expect(after.workout_sets).toEqual(before.workout_sets);
    expect(after.settings).toEqual(before.settings);
    expect(withoutV9Columns(after.workouts)).toEqual(
      before.workouts.map((r) => ({ ...r, accessoriesTracked: null })),
    );
    expect(withoutV8Columns(after.exercises)).toEqual(
      before.exercises.map((r) => ({
        ...r,
        accessoriesChosen: null,
        notes: r.id === 'seed-squat' ? 'nota' : r.notes, // v7: merged from the planned note
        movementPattern:
          { 'seed-squat': 'squat', 'seed-bench-press': 'push_upper' }[r.id as string] ??
          'isolation',
      })),
    );
  });

  it('reads old data through the repositories exactly as before: no accessories anywhere', async () => {
    const repos = await createSqliteRepositories(await buildV5Database(), {
      seed: false,
      now: clock,
    });
    const w1 = (await repos.workouts.getById('w1'))!;
    expect('accessoriesTracked' in w1).toBe(false);
    expect(
      w1.exercises.map((e) => [e.id, e.sets.map((s) => [s.weightKg, s.reps, s.completed])]),
    ).toEqual([
      [
        'we1',
        [
          [100, 5, true],
          [105, 3, true],
        ],
      ],
      ['we2', [[undefined, undefined, true]]],
    ]);
    for (const e of w1.exercises) for (const s of e.sets) expect('accessoryIds' in s).toBe(false);
    expect((await repos.workouts.getInProgress())?.id).toBe('w2');
    expect((await repos.settings.get()).unit).toBe('lb');
    expect((await repos.settings.get()).accessoriesEnabled).toBe(false);
    expect((await repos.routines.getDay('d1'))?.groups).toHaveLength(1);
    const history = await repos.workouts.getExerciseHistory('seed-squat');
    expect(history.map((h) => h.workout.id)).toEqual(['w1']);
  });

  it('keeps the old records and summaries: existing sets are "sin accesorios"', async () => {
    const repos = await createSqliteRepositories(await buildV5Database(), {
      seed: false,
      now: clock,
    });
    const services = createDomainServices(repos, { now: clock });
    const summary = await services.getWorkoutSummary('w1');
    expect(summary.completedSets).toBe(3);
    expect(summary.volumeKg).toBe(100 * 5 + 105 * 3);
    expect(summary.personalRecords).toEqual([]);
    const squat = summary.exercises.find((e) => e.exerciseId === 'seed-squat')!;
    expect(squat.bestSet).toMatchObject({ weightKg: 100, reps: 5 }); // best e1RM
    expect('bestSetAccessoryIds' in squat).toBe(false);
    const progress = await services.getExerciseProgress('seed-squat');
    expect(progress.map((p) => [p.workoutId, p.bestWeightKg, p.volumeKg])).toEqual([
      ['w1', 105, 815],
    ]);
    expect(await services.getAccessoryFilters('seed-squat')).toEqual([]);
  });

  it('exports the old data as a v6 file without accessory links and imports it back', async () => {
    const repos = await createSqliteRepositories(await buildV5Database(), {
      seed: false,
      now: clock,
    });
    const services = createDomainServices(repos, { now: clock });
    const payload = await services.exportAllData();
    expect(payload.version).toBe(9);
    expect(payload.data.accessories).toHaveLength(6);
    expect(payload.data.workoutSetAccessories).toEqual([]);
    expect(payload.data.exerciseAccessories).toEqual([]);
    expect(payload.data.workouts.map((w) => w.id).sort()).toEqual(['w1', 'w2']);
    const result = await services.importAllData(JSON.parse(JSON.stringify(payload)));
    expect(result.skipped).toBeUndefined();
    expect(await repos.accessories.list()).toHaveLength(6);
  });

  it('trains with accessories on top of the migrated data', async () => {
    const repos = await createSqliteRepositories(await buildV5Database(), {
      seed: false,
      now: clock,
    });
    const set = await repos.workouts.setSetAccessories('s4', ['seed-accessory-belt']);
    expect(set.accessoryIds).toEqual(['seed-accessory-belt']);
    const again = (await repos.workouts.getById('w2'))!;
    expect(again.exercises[0]?.sets[0]?.accessoryIds).toEqual(['seed-accessory-belt']);
  });
});
