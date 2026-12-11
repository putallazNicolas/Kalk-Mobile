import { createSqlJsDriver } from '../testing/sqlJsDriver';
import { withoutV8Columns, withoutV9Columns } from '../testing/v8Columns';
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
const owner = ['local-user', 'local-user'];

/**
 * A database exactly as the PREVIOUS app version (schema v7, "V1.1") left it: two routines (the
 * second archived), three days, planned exercises with a superset and a deleted group, workouts
 * (finished, soft-deleted, in progress) with sets, accessories and their links, fixed notes and
 * settings (one of them per device).
 */
async function buildV7Database(): Promise<Driver> {
  const driver = await createSqlJsDriver();
  await runMigrations(
    driver,
    MIGRATIONS.filter((m) => m.version <= 7),
  );
  expect(await version(driver)).toBe(7);
  const run = (sql: string, params: (string | number | null)[] = []) => driver.run(sql, params);
  // seed-squat is the untouched catalog; seed-bench was edited (note); custom-1 is the user's
  for (const [id, name, custom, notes, updated] of [
    ['seed-squat', 'Sentadilla', 0, null, T],
    ['seed-bench-press', 'Press banca', 0, 'Agarre medio', '2026-11-15T09:00:00.000Z'],
    ['custom-1', 'Mi press', 1, 'Mi nota', T],
  ] as const) {
    await run(
      `INSERT INTO exercises ("id","name","muscleGroup","equipment","notes","trackingType","isCustom","createdAt","updatedAt","ownerId","createdBy")
       VALUES (?,?,'chest','barbell',?,'reps',?,?,?,?,?)`,
      [id, name, notes, custom, T, updated, ...owner],
    );
  }
  for (const [id, active, archived] of [
    ['r1', 1, 0],
    ['r2', 0, 1],
  ] as const) {
    await run(
      `INSERT INTO routines ("id","name","isActive","archived","createdAt","updatedAt","ownerId","createdBy")
       VALUES (?,?,?,?,?,?,?,?)`,
      [id, id.toUpperCase(), active, archived, T, T, ...owner],
    );
  }
  for (const [id, routine, order] of [
    ['d1', 'r1', 0],
    ['d2', 'r1', 1],
    ['d3', 'r2', 0],
  ] as const) {
    await run(`INSERT INTO routine_days ("id","routineId","name","order") VALUES (?,?,?,?)`, [
      id,
      routine,
      id.toUpperCase(),
      order,
    ]);
  }
  await run(
    `INSERT INTO planned_groups ("id","dayId","restBetweenExercisesSeconds","restBetweenRoundsSeconds","createdAt","updatedAt","deletedAt")
     VALUES ('g1','d1',30,90,?,?,NULL), ('g0','d1',30,90,?,?,?)`,
    [T, T, T, T, T],
  );
  for (const [id, day, ex, order, group] of [
    ['p1', 'd1', 'seed-squat', 0, 'g1'],
    ['p2', 'd1', 'seed-bench-press', 1, 'g1'],
    ['p3', 'd2', 'custom-1', 0, null],
  ] as const) {
    await run(
      `INSERT INTO planned_exercises ("id","dayId","exerciseId","groupId","order","repsMode","plannedSets","restSeconds")
       VALUES (?,?,?,?,?,'same',?,90)`,
      [id, day, ex, group, order, PLAN],
    );
  }
  for (const [id, finished, deleted] of [
    ['w1', '2026-11-10T11:00:00.000Z', null],
    ['w2', '2026-11-12T11:00:00.000Z', null],
    ['w0', '2026-11-05T11:00:00.000Z', '2026-11-06T09:00:00.000Z'],
    ['w3', null, null],
  ] as const) {
    await run(
      `INSERT INTO workouts ("id","routineId","dayId","name","kind","startedAt","finishedAt","notes","deletedAt","ownerId","createdBy")
       VALUES (?,'r1','d1','D1','routine','2026-11-10T10:00:00.000Z',?,'buen día',?,?,?)`,
      [id, finished, deleted, ...owner],
    );
  }
  await run(
    `INSERT INTO workout_groups ("id","workoutId","plannedGroupId","restBetweenExercisesSeconds","restBetweenRoundsSeconds","createdAt","updatedAt","deletedAt")
     VALUES ('wg1','w1','g1',30,90,?,?,NULL)`,
    [T, T],
  );
  for (const [id, workout, ex, order, group, note] of [
    ['we1', 'w1', 'seed-squat', 0, 'wg1', 'pesada'],
    ['we2', 'w1', 'seed-bench-press', 1, 'wg1', null],
    ['we3', 'w3', 'custom-1', 0, null, null],
  ] as const) {
    await run(
      `INSERT INTO workout_exercises ("id","workoutId","exerciseId","groupId","order","origin","plannedSets","plannedReps","plannedSetReps","restSeconds","skipped","note")
       VALUES (?,?,?,?,?,'planned',2,'2 × 10',?,60,0,?)`,
      [id, workout, ex, group, order, JSON.stringify(['10', '10']), note],
    );
  }
  await run(
    `INSERT INTO workout_sets ("id","workoutExerciseId","setIndex","source","weightKg","reps","completed","completedAt")
     VALUES ('s1','we1',0,'planned',100,5,1,'2026-11-10T10:10:00.000Z'),
            ('s2','we1',1,'planned',105,3,1,'2026-11-10T10:15:00.000Z'),
            ('s3','we2',0,'planned',60,8,1,'2026-11-10T10:20:00.000Z'),
            ('s4','we3',0,'planned',102.5,NULL,0,NULL)`,
  );
  await run(
    `INSERT INTO accessory ("id","name","seedKey","isCustom","isVisible","order","defaultPatterns","createdAt","updatedAt","ownerId","createdBy")
     VALUES ('acc-seed','Straps','straps',0,0,0,'[]',?,?,?,?),
            ('acc-seed-edited','Cinturón','belt',0,1,1,'[]',?,'2026-11-20T09:00:00.000Z',?,?),
            ('acc-mine','Mi banda',NULL,1,1,2,'["pull"]',?,?,?,?)`,
    [T, T, ...owner, T, ...owner, T, T, ...owner],
  );
  await run(
    `INSERT INTO workout_set_accessory ("workoutSetId","accessoryId","createdAt") VALUES ('s1','acc-mine',?)`,
    [T],
  );
  await run(
    `INSERT INTO exercise_accessory ("exerciseId","accessoryId","order","updatedAt") VALUES ('seed-squat','acc-mine',0,?)`,
    [T],
  );
  await run(
    `INSERT INTO settings ("key","value") VALUES ('unit','"lb"'), ('restNotifications','"on"'), ('hintsSeen','{"swipeSet":true}')`,
  );
  return driver;
}

const TABLES = [
  'routines',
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
  'exercises',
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

const outbox = async (driver: Driver) =>
  (
    await driver.all<{ entity: string; id: string }>(
      'SELECT "entity","id" FROM sync_outbox ORDER BY "entity","id"',
    )
  ).map((r) => `${r.entity}:${r.id}`);

describe('sqlite migration v7 -> v8 with real V1.1 data', () => {
  it('is the latest schema version and runs only once', async () => {
    expect(LATEST_SCHEMA_VERSION).toBe(10);
    const driver = await buildV7Database();
    await createSqliteRepositories(driver, { seed: false, now: clock });
    expect(await version(driver)).toBe(10);
    const before = await snapshotTables(driver);
    const state = await driver.all('SELECT * FROM sync_state');
    const queued = await outbox(driver);
    await createSqliteRepositories(driver, { seed: false, now: clock });
    expect(await snapshotTables(driver)).toEqual(before);
    expect(await driver.all('SELECT * FROM sync_state')).toEqual(state);
    expect(await outbox(driver)).toEqual(queued);
  });

  it('changes no stored value: only authorId and weekId are new on routines and days', async () => {
    const driver = await buildV7Database();
    const before = await snapshotTables(driver);
    await createSqliteRepositories(driver, { seed: false, now: clock });
    const after = await snapshotTables(driver);
    for (const table of TABLES) {
      if (table === 'routines' || table === 'routine_days') continue;
      const rows =
        table === 'workouts'
          ? withoutV9Columns(after[table])
          : table === 'exercises'
            ? withoutV8Columns(after[table]) // v10 added exercises.authorId
            : after[table];
      expect(rows).toEqual(before[table]);
    }
    expect(withoutV8Columns(after.routines)).toEqual(before.routines);
    expect(withoutV8Columns(after.routine_days)).toEqual(before.routine_days);
  });

  it('gives every routine one week (order 0), every day its routine week and the author the owner', async () => {
    const driver = await buildV7Database();
    await createSqliteRepositories(driver, { seed: false, now: clock });
    const weeks = await driver.all<{ id: string; routineId: string; order: number; name: null }>(
      'SELECT * FROM routine_weeks ORDER BY "routineId"',
    );
    expect(weeks.map((w) => [w.routineId, w.order, w.name])).toEqual([
      ['r1', 0, null],
      ['r2', 0, null],
    ]);
    const weekOf = new Map(weeks.map((w) => [w.routineId, w.id]));
    for (const day of await driver.all<{ routineId: string; weekId: string }>(
      'SELECT * FROM routine_days',
    )) {
      expect(day.weekId).toBe(weekOf.get(day.routineId));
    }
    expect(
      await driver.all('SELECT "id","ownerId","authorId" FROM routines ORDER BY "id"'),
    ).toEqual([
      { id: 'r1', ownerId: 'local-user', authorId: 'local-user' },
      { id: 'r2', ownerId: 'local-user', authorId: 'local-user' },
    ]);
    // the owner stays "local-user" until login
    expect(await driver.all(`SELECT "id" FROM exercises WHERE "ownerId" <> 'local-user'`)).toEqual(
      [],
    );
  });

  it('reads weeks and authors through the repositories', async () => {
    const driver = await buildV7Database();
    const repos = await createSqliteRepositories(driver, { seed: false, now: clock });
    const routine = (await repos.routines.getById('r1'))!;
    expect(routine.authorId).toBe('local-user');
    expect(routine.days.map((d) => d.id)).toEqual(['d1', 'd2']);
    const weekId = routine.days[0]!.weekId;
    expect(weekId).toEqual(expect.any(String));
    expect(routine.days[1]!.weekId).toBe(weekId);
    const added = await repos.routines.addDay('r1', { name: 'Nuevo' });
    expect(added.weekId).toBe(weekId);
    const created = await repos.routines.create({ name: 'Otra' });
    const day = await repos.routines.addDay(created.id, { name: 'X' });
    expect(day.weekId).toBeDefined();
    expect(day.weekId).not.toBe(weekId);
    expect((await driver.first<{ n: number }>('SELECT COUNT(*) AS n FROM routine_weeks'))?.n).toBe(
      3,
    );
  });

  it('creates sync_state: a device id once, no account, cursor 0, finished workouts counted', async () => {
    const driver = await buildV7Database();
    await createSqliteRepositories(driver, { seed: false, now: clock });
    const state = await driver.first<Record<string, unknown>>('SELECT * FROM sync_state');
    expect(state).toMatchObject({
      id: 1,
      accountId: '',
      since: 0,
      lastBackupAt: null,
      lastHlc: null,
      workoutsWithoutAccount: 0, // v8 counted 2 finished workouts; v9 starts the new started-workouts count
    });
    expect(String(state?.deviceId).length).toBeGreaterThan(10);
    await createSqliteRepositories(driver, { seed: false, now: clock });
    expect((await driver.first<{ deviceId: string }>('SELECT * FROM sync_state'))?.deviceId).toBe(
      state?.deviceId,
    );
  });

  it('queues every existing row once, except unedited catalog rows and per-device settings', async () => {
    const driver = await buildV7Database();
    await createSqliteRepositories(driver, { seed: false, now: clock });
    const queued = await outbox(driver);
    expect(queued).toEqual(
      [
        'accessory:acc-mine',
        'accessory:acc-seed-edited',
        'exercise:custom-1',
        'exercise:seed-bench-press',
        'exerciseAccessory:seed-squat:acc-mine',
        'plannedExercise:p1',
        'plannedExercise:p2',
        'plannedExercise:p3',
        'plannedGroup:g0',
        'plannedGroup:g1',
        'routine:r1',
        'routine:r2',
        'routineDay:d1',
        'routineDay:d2',
        'routineDay:d3',
        'routineWeek:' + (await weekIdOf(driver, 'r1')),
        'routineWeek:' + (await weekIdOf(driver, 'r2')),
        'setting:restNotifications',
        'setting:unit',
        'workout:w0',
        'workout:w1',
        'workout:w2',
        'workout:w3',
        'workoutExercise:we1',
        'workoutExercise:we2',
        'workoutExercise:we3',
        'workoutGroup:wg1',
        'workoutSet:s1',
        'workoutSet:s2',
        'workoutSet:s3',
        'workoutSet:s4',
        'workoutSetAccessory:s1:acc-mine',
      ].sort(),
    );
  });

  it('queues later changes with triggers, one pending row per row, deletes included', async () => {
    const driver = await buildV7Database();
    const repos = await createSqliteRepositories(driver, { seed: false, now: clock });
    await driver.run('DELETE FROM sync_outbox');

    const routine = await repos.routines.create({ name: 'Nueva' });
    const [week] = await driver.all<{ id: string }>(
      'SELECT "id" FROM routine_weeks WHERE "routineId" = ?',
      [routine.id],
    );
    expect(await outbox(driver)).toEqual(
      [`routine:${routine.id}`, `routineWeek:${week?.id}`].sort(),
    );

    // coalesced: many edits, one row
    await repos.routines.update(routine.id, { name: 'Otra' });
    await repos.routines.update(routine.id, { name: 'Otra 2' });
    expect(
      (
        await driver.first<{ n: number }>(
          `SELECT COUNT(*) AS n FROM sync_outbox WHERE "entity" = 'routine' AND "id" = ?`,
          [routine.id],
        )
      )?.n,
    ).toBe(1);

    // settings edit (not the per-device hints) and a composite-key row
    await driver.run('DELETE FROM sync_outbox');
    await repos.settings.update({ unit: 'kg' });
    await driver.run(
      `UPDATE settings SET "value" = '{"swipeSet":false}' WHERE "key" = 'hintsSeen'`,
    );
    expect(await outbox(driver)).toEqual(['setting:unit']);
    await driver.run('DELETE FROM sync_outbox');
    await driver.run(`DELETE FROM workout_set_accessory WHERE "workoutSetId" = 's1'`);
    expect(await outbox(driver)).toEqual(['workoutSetAccessory:s1:acc-mine']);

    // a physical delete cascades: every child is queued (it becomes a tombstone when read)
    await driver.run('DELETE FROM sync_outbox');
    const week1 = await weekIdOf(driver, 'r1');
    await repos.routines.delete('r1');
    const queued = await outbox(driver);
    for (const expected of [
      'routine:r1',
      'routineDay:d1',
      'routineDay:d2',
      'plannedExercise:p1',
      'plannedExercise:p3',
      'plannedGroup:g1', // tombstoned (soft delete)
    ]) {
      expect(queued).toContain(expected);
    }
    expect(queued).toContain(`routineWeek:${week1}`);
  });

  it('switches the triggers off while sync_flags.applying is 1', async () => {
    const driver = await buildV7Database();
    await createSqliteRepositories(driver, { seed: false, now: clock });
    await driver.run('DELETE FROM sync_outbox');
    await driver.run(`UPDATE sync_flags SET "value" = 1 WHERE "key" = 'applying'`);
    await driver.run(`UPDATE routines SET "name" = 'quiet' WHERE "id" = 'r1'`);
    await driver.run(`DELETE FROM routines WHERE "id" = 'r2'`);
    expect(await outbox(driver)).toEqual([]);
    await driver.run(`UPDATE sync_flags SET "value" = 0 WHERE "key" = 'applying'`);
    await driver.run(`UPDATE routines SET "name" = 'loud' WHERE "id" = 'r1'`);
    expect(await outbox(driver)).toEqual(['routine:r1']);
  });

  it('keeps the app working: a snapshot restores to the same data', async () => {
    const driver = await buildV7Database();
    const repos = await createSqliteRepositories(driver, { seed: false, now: clock });
    const snapshot = await repos.backup.snapshot();
    expect(snapshot.routines.map((r) => r.authorId)).toEqual(['local-user', 'local-user']);
    await repos.backup.restore(snapshot);
    expect(await repos.backup.snapshot()).toEqual(snapshot);
  });
});

async function weekIdOf(driver: Driver, routineId: string): Promise<string | undefined> {
  return (
    await driver.first<{ id: string }>('SELECT "id" FROM routine_weeks WHERE "routineId" = ?', [
      routineId,
    ])
  )?.id;
}
