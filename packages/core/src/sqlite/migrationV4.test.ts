import { EXERCISE_SEED, seedExerciseId } from '../seed';
import { createDomainServices } from '../services';
import { createSqlJsDriver } from '../testing/sqlJsDriver';
import { LATEST_SCHEMA_VERSION, MIGRATIONS, runMigrations } from './migrations';
import { withoutV8Columns, withoutV9Columns } from '../testing/v8Columns';
import { createSqliteRepositories } from './index';

const NOW = new Date('2026-11-28T12:00:00.000Z');
const clock = () => NOW;

type Driver = Awaited<ReturnType<typeof createSqlJsDriver>>;
const version = async (driver: Driver) =>
  (await driver.first<{ user_version: number }>('PRAGMA user_version'))?.user_version;

const NEW_TIMED = [
  'seed-side-plank',
  'seed-hollow-hold',
  'seed-wall-sit',
  'seed-dead-hang',
  'seed-l-sit',
];

/**
 * A database exactly as the PREVIOUS app version (schema v3) left it: the catalog as it was
 * (plank and farmer's walk as reps exercises), a routine that plans the plank, a finished workout
 * that used the farmer's walk (so it has sets) and one in progress with the squat.
 */
async function buildV3Database(options: { catalog?: boolean } = {}): Promise<Driver> {
  const driver = await createSqlJsDriver();
  await runMigrations(
    driver,
    MIGRATIONS.filter((m) => m.version <= 3),
  );
  expect(await version(driver)).toBe(3);
  const t = '2026-10-01T09:00:00.000Z';
  const owner = ['local-user', 'local-user'];
  const insertExercise = (id: string, name: string, group: string, custom: 0 | 1) =>
    driver.run(
      `INSERT INTO exercises ("id","name","muscleGroup","equipment","isCustom","createdAt","updatedAt","ownerId","createdBy")
       VALUES (?,?,?,'bodyweight',?,?,?,?,?)`,
      [id, name, group, custom, t, t, ...owner],
    );
  if (options.catalog !== false) {
    await insertExercise('seed-squat', 'Sentadilla', 'quads', 0);
    await insertExercise('seed-plank', 'Plancha', 'core', 0);
    await insertExercise('seed-farmer-walk', 'Caminata del granjero', 'forearms', 0);
  }
  await insertExercise('custom-plank', 'Mi plancha', 'core', 1);

  await driver.run(
    `INSERT INTO routines ("id","name","isActive","archived","createdAt","updatedAt","ownerId","createdBy")
     VALUES ('r1','Rutina',1,0,?,?,?,?)`,
    [t, t, ...owner],
  );
  await driver.run(
    `INSERT INTO routine_days ("id","routineId","name","order") VALUES ('d1','r1','Día A',0)`,
  );
  if (options.catalog !== false) {
    await driver.run(
      `INSERT INTO planned_exercises ("id","dayId","exerciseId","order","repsMode","plannedSets","restSeconds","notes")
       VALUES ('p1','d1','seed-plank',0,'same',?,60,'nota')`,
      [JSON.stringify([{ reps: '10' }, { reps: '10' }])],
    );
  }
  await driver.run(
    `INSERT INTO planned_exercises ("id","dayId","exerciseId","order","repsMode","plannedSets","restSeconds","notes")
     VALUES ('p2','d1','custom-plank',1,'perSet',?,NULL,NULL)`,
    [JSON.stringify([{ reps: '12' }, { reps: 'AMRAP' }])],
  );

  const insertWorkout = (id: string, start: string, end: string | null) =>
    driver.run(
      `INSERT INTO workouts ("id","routineId","dayId","name","kind","startedAt","finishedAt","notes","ownerId","createdBy")
       VALUES (?,'r1','d1','Día A','routine',?,?,NULL,?,?)`,
      [id, start, end, ...owner],
    );
  await insertWorkout('w1', '2026-10-10T10:00:00.000Z', '2026-10-10T11:00:00.000Z');
  await insertWorkout('w2', '2026-11-27T10:00:00.000Z', null);
  const insertWe = (id: string, workout: string, ex: string, order: number) =>
    driver.run(
      `INSERT INTO workout_exercises ("id","workoutId","exerciseId","order","plannedSets","plannedReps","plannedSetReps","restSeconds","notes","skipped","origin")
       VALUES (?,?,?,?,2,'2 × 10',?,60,NULL,0,'planned')`,
      [id, workout, ex, order, JSON.stringify(['10', '10'])],
    );
  const insertSet = (id: string, we: string, index: number, kg: number, reps: number | null) =>
    driver.run(
      `INSERT INTO workout_sets ("id","workoutExerciseId","setIndex","weightKg","reps","completed","completedAt","source")
       VALUES (?,?,?,?,?,?,?,'planned')`,
      [
        id,
        we,
        index,
        kg,
        reps,
        reps === null ? 0 : 1,
        reps === null ? null : '2026-10-10T10:30:00.000Z',
      ],
    );
  if (options.catalog !== false) {
    await insertWe('we1', 'w1', 'seed-farmer-walk', 0);
    await insertSet('s1', 'we1', 0, 20, 30);
    await insertSet('s2', 'we1', 1, 20, 25);
    await insertWe('we2', 'w2', 'seed-squat', 0);
    await insertSet('s3', 'we2', 0, 100, 5);
    await insertSet('s4', 'we2', 1, 100, null);
  }
  await insertWe('we3', 'w1', 'custom-plank', 1);
  await insertSet('s5', 'we3', 0, 0, 45);
  await driver.run(`INSERT INTO settings ("key","value") VALUES ('unit','"lb"')`);
  return driver;
}

const TABLES = [
  'routines',
  'routine_days',
  'workouts',
  'workout_exercises',
  'workout_sets',
  'settings',
] as const;

type Rows = Record<string, unknown>[];

const snapshotTables = async (driver: Driver): Promise<Record<(typeof TABLES)[number], Rows>> => {
  const result = {} as Record<(typeof TABLES)[number], Rows>;
  for (const table of TABLES) {
    result[table] = await driver.all<Record<string, unknown>>(
      `SELECT * FROM ${table} ORDER BY rowid`,
    );
  }
  return result;
};

describe('sqlite migration v3 -> v4 with real v3 data', () => {
  it('is the latest schema version and runs only once', async () => {
    expect(LATEST_SCHEMA_VERSION).toBe(10);
    const driver = await buildV3Database();
    await createSqliteRepositories(driver, { seed: false, now: clock });
    expect(await version(driver)).toBe(10);
    const before = await driver.all('SELECT * FROM exercises ORDER BY id');
    await createSqliteRepositories(driver, { seed: false, now: clock });
    expect(await driver.all('SELECT * FROM exercises ORDER BY id')).toEqual(before);
  });

  it('keeps every stored value: old columns identical, new ones take their defaults', async () => {
    const driver = await buildV3Database();
    const before = {
      ...(await snapshotTables(driver)),
      exercises: await driver.all<Record<string, unknown>>('SELECT * FROM exercises ORDER BY id'),
    };
    await createSqliteRepositories(driver, { seed: false, now: clock });
    const after = await snapshotTables(driver);

    expect(withoutV8Columns(after.routines)).toEqual(before.routines);
    expect(withoutV8Columns(after.routine_days)).toEqual(before.routine_days);
    expect(withoutV9Columns(after.workouts)).toEqual(
      before.workouts.map((row) => ({
        ...row,
        planGroupsSnapshot: null,
        accessoriesTracked: null,
      })), // v5
    );
    expect(after.settings).toEqual(before.settings);
    expect(after.workout_exercises).toEqual(
      before.workout_exercises.map((row) => ({
        ...row,
        plannedSetDurations: null,
        groupId: null,
        note: null,
      })),
    );
    expect(after.workout_sets).toEqual(
      before.workout_sets.map((row) => ({ ...row, durationSeconds: null })),
    );

    // exercises: the old rows keep every old value; trackingType 'reps', usesLoad NULL
    const unchanged = ['seed-squat', 'custom-plank'];
    for (const id of unchanged) {
      const old = before.exercises.find((e) => e.id === id)!;
      const now = await driver.first(`SELECT * FROM exercises WHERE "id" = ?`, [id]);
      expect(now).toEqual({
        ...old,
        trackingType: 'reps',
        usesLoad: null,
        accessoriesChosen: null, // v6
        authorId: null, // v10
        movementPattern: id === 'seed-squat' ? 'squat' : 'isolation', // v6
      });
    }
  });

  it('reads old data through the repositories exactly as before (no new keys)', async () => {
    const driver = await buildV3Database();
    const repos = await createSqliteRepositories(driver, { seed: false, now: clock });
    const squat = (await repos.exercises.getById('seed-squat'))!;
    expect(squat).toEqual({
      id: 'seed-squat',
      name: 'Sentadilla',
      muscleGroup: 'quads',
      equipment: 'bodyweight',
      isCustom: false,
      trackingType: 'reps',
      movementPattern: 'squat', // v6
      createdAt: '2026-10-01T09:00:00.000Z',
      updatedAt: '2026-10-01T09:00:00.000Z',
      ownerId: 'local-user',
      createdBy: 'local-user',
    });
    const w1 = (await repos.workouts.getById('w1'))!;
    expect(w1.exercises[0]!.sets.map((s) => [s.weightKg, s.reps, s.completed])).toEqual([
      [20, 30, true],
      [20, 25, true],
    ]);
    for (const e of w1.exercises) {
      expect('plannedSetDurations' in e).toBe(false);
      for (const s of e.sets) expect('durationSeconds' in s).toBe(false);
    }
    const day = (await repos.routines.getDay('d1'))!;
    expect(day.exercises[1]!.plannedSets).toEqual([{ reps: '12' }, { reps: 'AMRAP' }]);
    expect((await repos.settings.get()).unit).toBe('lb');
  });

  describe('Seed v4', () => {
    it('makes the plank timed (no sets) and keeps the farmer walk as reps (has sets)', async () => {
      const driver = await buildV3Database();
      const repos = await createSqliteRepositories(driver, { seed: false, now: clock });
      const plank = (await repos.exercises.getById('seed-plank'))!;
      expect(plank.trackingType).toBe('time');
      expect('usesLoad' in plank).toBe(false);
      const walk = (await repos.exercises.getById('seed-farmer-walk'))!;
      expect(walk.trackingType).toBe('reps');
      expect('usesLoad' in walk).toBe(false);
      // the plank's plan stays valid: reps -> a duration
      const planned = (await repos.routines.getDay('d1'))!.exercises[0]!;
      expect(planned.exerciseId).toBe('seed-plank');
      expect(planned.plannedSets).toEqual([
        { reps: '', durationSeconds: 10 },
        { reps: '', durationSeconds: 10 },
      ]);
      // custom exercises are never touched
      expect((await repos.exercises.getById('custom-plank'))!.trackingType).toBe('reps');
    });

    it('makes the farmer walk timed with load when it has no sets', async () => {
      const driver = await buildV3Database();
      await driver.run(`DELETE FROM workout_exercises WHERE "exerciseId" = 'seed-farmer-walk'`);
      const repos = await createSqliteRepositories(driver, { seed: false, now: clock });
      expect(await repos.exercises.getById('seed-farmer-walk')).toMatchObject({
        trackingType: 'time',
        usesLoad: true,
      });
    });

    it('keeps the plank as reps when it has sets, and its plan untouched', async () => {
      const driver = await buildV3Database();
      await driver.run(
        `INSERT INTO workout_exercises ("id","workoutId","exerciseId","order","plannedSets","plannedReps","plannedSetReps","skipped","origin")
         VALUES ('wePlank','w1','seed-plank',5,1,'10','["10"]',0,'planned')`,
      );
      await driver.run(
        `INSERT INTO workout_sets ("id","workoutExerciseId","setIndex","weightKg","reps","completed","source")
         VALUES ('sPlank','wePlank',0,NULL,NULL,0,'planned')`,
      );
      const repos = await createSqliteRepositories(driver, { seed: false, now: clock });
      expect((await repos.exercises.getById('seed-plank'))!.trackingType).toBe('reps');
      expect((await repos.routines.getDay('d1'))!.exercises[0]!.plannedSets).toEqual([
        { reps: '10' },
        { reps: '10' },
      ]);
    });

    it('inserts the five new timed exercises, once, by id', async () => {
      const driver = await buildV3Database();
      // one of them was already created by hand with the same id: it is not overwritten
      await driver.run(
        `INSERT INTO exercises ("id","name","muscleGroup","equipment","isCustom","createdAt","updatedAt","ownerId","createdBy")
         VALUES ('seed-l-sit','L-sit viejo','core','other',0,'2026-10-02T00:00:00.000Z','2026-10-02T00:00:00.000Z','local-user','local-user')`,
      );
      const repos = await createSqliteRepositories(driver, { seed: false, now: clock });
      const byId = async (id: string) => (await repos.exercises.getById(id))!;
      expect(await byId('seed-side-plank')).toMatchObject({
        name: 'Plancha lateral por lado',
        muscleGroup: 'core',
        equipment: 'bodyweight',
        trackingType: 'time',
        isCustom: false,
      });
      expect(await byId('seed-hollow-hold')).toMatchObject({
        name: 'Hollow hold',
        muscleGroup: 'core',
      });
      expect(await byId('seed-wall-sit')).toMatchObject({
        name: 'Sentadilla isométrica en pared',
        muscleGroup: 'quads',
      });
      expect(await byId('seed-dead-hang')).toMatchObject({
        name: 'Colgado en barra',
        muscleGroup: 'back',
        secondaryMuscleGroups: ['forearms'],
      });
      expect(await byId('seed-l-sit')).toMatchObject({ name: 'L-sit viejo', trackingType: 'reps' });
      for (const id of NEW_TIMED.filter((id) => id !== 'seed-l-sit')) {
        expect((await byId(id)).trackingType).toBe('time');
      }
    });

    it('does nothing to a database without the catalog (seed: false on a fresh install)', async () => {
      const driver = await createSqlJsDriver();
      const repos = await createSqliteRepositories(driver, { seed: false, now: clock });
      expect(await repos.exercises.list()).toEqual([]);
      const old = await buildV3Database({ catalog: false });
      const oldRepos = await createSqliteRepositories(old, { seed: false, now: clock });
      expect((await oldRepos.exercises.list()).map((e) => e.id)).toEqual(['custom-plank']);
    });

    it('a fresh install gets the same catalog from the seed', async () => {
      const repos = await createSqliteRepositories(await createSqlJsDriver(), { now: clock });
      const all = await repos.exercises.list();
      expect(all).toHaveLength(EXERCISE_SEED.length);
      const timed = Object.fromEntries(
        all.filter((e) => e.trackingType === 'time').map((e) => [e.id, e.usesLoad === true]),
      );
      expect(timed).toEqual({
        'seed-plank': false,
        'seed-farmer-walk': true,
        ...Object.fromEntries(NEW_TIMED.map((id) => [id, false])),
      });
    });

    it('an upgraded database ends up with the same catalog as a fresh one', async () => {
      const upgraded = await createSqliteRepositories(
        await (async () => {
          const driver = await buildV3Database();
          // the whole old catalog, as the previous version seeded it
          for (const item of EXERCISE_SEED) {
            await driver.run(
              `INSERT OR IGNORE INTO exercises ("id","name","muscleGroup","equipment","isCustom","createdAt","updatedAt","ownerId","createdBy")
               VALUES (?,?,?,?,0,'2026-10-01T09:00:00.000Z','2026-10-01T09:00:00.000Z','local-user','local-user')`,
              [seedExerciseId(item.key), item.name, item.muscleGroup, item.equipment],
            );
          }
          // that version had no timed exercises: its sets prove it, the catalog ones have none
          await driver.run(
            `DELETE FROM exercises WHERE "id" LIKE 'seed-%' AND "id" IN (${NEW_TIMED.map((id) => `'${id}'`).join(',')})`,
          );
          return driver;
        })(),
        { now: clock },
      );
      const fresh = await createSqliteRepositories(await createSqlJsDriver(), { now: clock });
      const shape = async (r: typeof fresh) =>
        (await r.exercises.list({ includeArchived: true }))
          .filter((e) => !e.isCustom)
          .map((e) => ({
            id: e.id,
            name: e.name,
            muscleGroup: e.muscleGroup,
            secondaryMuscleGroups: e.secondaryMuscleGroups,
            trackingType: e.id === 'seed-farmer-walk' ? 'reps' : e.trackingType,
            usesLoad: e.id === 'seed-farmer-walk' ? undefined : e.usesLoad,
          }));
      // the farmer walk has sets in the fixture, so it stays as reps on the upgraded one
      expect(await shape(upgraded)).toEqual(await shape(fresh));
    });
  });

  it('works end to end on the upgraded database', async () => {
    const driver = await buildV3Database();
    const repos = await createSqliteRepositories(driver, { now: clock });
    const services = createDomainServices(repos, { now: clock });
    // the workout in progress keeps going, and a timed exercise can be added to it
    await services.completeSet('s4', { weightKg: 100, reps: 5 });
    const detail = await services.addExercisesToWorkout('w2', ['seed-side-plank']);
    expect(detail.exercises[1]).toMatchObject({
      plannedSetDurations: [30],
      plannedSetReps: [''],
    });
    expect((await services.finishWorkout('w2')).finishedAt).toBeDefined();
    expect((await services.getWorkoutSummary('w2')).volumeKg).toBe(1000);
  });

  it('rolls back the whole migration if a step fails (old data stays as it was)', async () => {
    const driver = await buildV3Database();
    const v4 = MIGRATIONS.find((m) => m.version === 4)!;
    const broken = [
      ...MIGRATIONS.filter((m) => m.version <= 3),
      { version: 4, up: [...v4.up, 'THIS IS NOT SQL'] },
    ];
    await expect(runMigrations(driver, broken)).rejects.toBeDefined();
    expect(await version(driver)).toBe(3);
    const row = await driver.first<Record<string, unknown>>(
      `SELECT * FROM exercises WHERE "id" = 'seed-plank'`,
    );
    expect(row).not.toHaveProperty('trackingType');
    expect(
      await driver.first(`SELECT 1 AS one FROM exercises WHERE "id" = 'seed-l-sit'`),
    ).toBeNull();
  });
});
