import { createDomainServices } from '../services';
import { createSqlJsDriver } from '../testing/sqlJsDriver';
import { LATEST_SCHEMA_VERSION, MIGRATIONS, runMigrations } from './migrations';
import { withoutV8Columns, withoutV9Columns } from '../testing/v8Columns';
import { createSqliteRepositories } from './index';

const NOW = new Date('2026-12-06T12:00:00.000Z');
const clock = () => NOW;

type Driver = Awaited<ReturnType<typeof createSqlJsDriver>>;
const version = async (driver: Driver) =>
  (await driver.first<{ user_version: number }>('PRAGMA user_version'))?.user_version;

const PLAN = JSON.stringify([{ reps: '10' }, { reps: '10' }]);
const SNAPSHOT = JSON.stringify([
  { plannedExerciseId: 'p1', exerciseId: 'seed-squat', plannedSets: 2, plannedReps: '2 × 10' },
]);

/**
 * A database exactly as the PREVIOUS app version (schema v6) left it. Routine R1 (older) has the
 * days D1 and D2, routine R2 (newer) the day D3. Planned notes (the order is routine -> day ->
 * exercise, NOT the insertion order):
 *   squat:  D1 "Pausa abajo", D2 "Pausa abajo" (same), D3 "Codos pegados" (already in its fixed
 *           note), D3 "Pausa abajo" (same again), D3 "Subir de a poco"
 *   bench:  D1 "Agarre medio", D3 "  Agarre cerrado  "
 *   custom: D2 "Cuidado hombro", D3 "Otra"
 *   plank:  blank "   " (nothing to merge)
 */
async function buildV6Database(): Promise<Driver> {
  const driver = await createSqlJsDriver();
  await runMigrations(
    driver,
    MIGRATIONS.filter((m) => m.version <= 6),
  );
  expect(await version(driver)).toBe(6);
  const t = '2026-11-01T09:00:00.000Z';
  const owner = ['local-user', 'local-user'];
  for (const [id, name, custom, tracking, notes] of [
    ['seed-squat', 'Sentadilla', 0, 'reps', 'Codos pegados'],
    ['seed-bench-press', 'Press banca', 0, 'reps', null],
    ['seed-plank', 'Plancha', 0, 'time', null],
    ['custom-1', 'Mi press', 1, 'reps', null],
    ['custom-2', 'Mi curl', 1, 'reps', 'Mi nota'],
  ] as const) {
    await driver.run(
      `INSERT INTO exercises ("id","name","muscleGroup","equipment","notes","trackingType","isCustom","createdAt","updatedAt","ownerId","createdBy")
       VALUES (?,?,'chest','barbell',?,?,?,?,?,?,?)`,
      [id, name, notes, tracking, custom, t, t, ...owner],
    );
  }
  // R2 is inserted FIRST on purpose: the merge follows createdAt, not rowid
  for (const [id, created] of [
    ['r2', '2026-11-20T09:00:00.000Z'],
    ['r1', '2026-11-01T09:00:00.000Z'],
  ] as const) {
    await driver.run(
      `INSERT INTO routines ("id","name","isActive","archived","createdAt","updatedAt","ownerId","createdBy")
       VALUES (?,?,0,0,?,?,?,?)`,
      [id, id.toUpperCase(), created, created, ...owner],
    );
  }
  for (const [id, routine, name, order] of [
    ['d3', 'r2', 'D3', 0],
    ['d2', 'r1', 'D2', 1],
    ['d1', 'r1', 'D1', 0],
  ] as const) {
    await driver.run(
      `INSERT INTO routine_days ("id","routineId","name","order") VALUES (?,?,?,?)`,
      [id, routine, name, order],
    );
  }
  const planned: [string, string, string, number, string | null][] = [
    ['p9', 'd3', 'seed-squat', 2, 'Subir de a poco'],
    ['p8', 'd3', 'custom-1', 3, 'Otra'],
    ['p7', 'd3', 'seed-squat', 1, 'Pausa abajo'],
    ['p6', 'd3', 'seed-bench-press', 4, '  Agarre cerrado  '],
    ['p5', 'd3', 'seed-squat', 0, 'Codos pegados'],
    ['p4', 'd2', 'custom-1', 1, 'Cuidado hombro'],
    ['p3', 'd2', 'seed-squat', 0, 'Pausa abajo'],
    ['p2', 'd1', 'seed-bench-press', 1, 'Agarre medio'],
    ['p1', 'd1', 'seed-squat', 0, 'Pausa abajo'],
    ['p10', 'd1', 'seed-plank', 2, '   '],
    ['p11', 'd1', 'custom-2', 3, null],
  ];
  for (const [id, day, exercise, order, notes] of planned) {
    await driver.run(
      `INSERT INTO planned_exercises ("id","dayId","exerciseId","order","repsMode","plannedSets","restSeconds","notes")
       VALUES (?,?,?,?,'same',?,90,?)`,
      [id, day, exercise, order, PLAN, notes],
    );
  }
  const insertWorkout = (id: string, start: string, end: string | null, deleted: string | null) =>
    driver.run(
      `INSERT INTO workouts ("id","routineId","dayId","name","kind","startedAt","finishedAt","notes","planSnapshot","deletedAt","ownerId","createdBy")
       VALUES (?,'r1','d1','D1','routine',?,?,'buen día',?,?,?,?)`,
      [id, start, end, SNAPSHOT, deleted, ...owner],
    );
  await insertWorkout('w1', '2026-11-10T10:00:00.000Z', '2026-11-10T11:00:00.000Z', null);
  await insertWorkout(
    'w0',
    '2026-11-05T10:00:00.000Z',
    '2026-11-05T11:00:00.000Z',
    '2026-11-06T09:00:00.000Z',
  );
  await insertWorkout('w2', '2026-11-28T10:00:00.000Z', null, null);
  for (const [id, workout, ex, order, legacyNotes] of [
    ['we1', 'w1', 'seed-squat', 0, 'copia vieja'],
    ['we2', 'w1', 'seed-plank', 1, null],
    ['we3', 'w2', 'seed-squat', 0, null],
  ] as const) {
    await driver.run(
      `INSERT INTO workout_exercises ("id","workoutId","exerciseId","order","origin","plannedExerciseId","plannedSets","plannedReps","plannedSetReps","plannedSetDurations","restSeconds","notes","skipped")
       VALUES (?,?,?,?,'planned',NULL,2,'2 × 10',?,NULL,60,?,0)`,
      [id, workout, ex, order, JSON.stringify(['10', '10']), legacyNotes],
    );
  }
  await driver.run(
    `INSERT INTO workout_sets ("id","workoutExerciseId","setIndex","source","weightKg","reps","durationSeconds","completed","completedAt")
     VALUES ('s1','we1',0,'planned',100,5,NULL,1,'2026-11-10T10:10:00.000Z'),
            ('s2','we1',1,'planned',105,3,NULL,1,'2026-11-10T10:15:00.000Z'),
            ('s3','we2',0,'planned',NULL,NULL,45,1,'2026-11-10T10:20:00.000Z'),
            ('s4','we3',0,'planned',102.5,NULL,NULL,0,NULL)`,
  );
  await driver.run(`INSERT INTO settings ("key","value") VALUES ('unit','"lb"')`);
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

describe('sqlite migration v6 -> v7 with real v6 data', () => {
  it('is the latest schema version and runs only once', async () => {
    expect(LATEST_SCHEMA_VERSION).toBe(10);
    const driver = await buildV6Database();
    await createSqliteRepositories(driver, { seed: false, now: clock });
    expect(await version(driver)).toBe(10);
    const before = await snapshotTables(driver);
    await createSqliteRepositories(driver, { seed: false, now: clock });
    expect(await snapshotTables(driver)).toEqual(before);
  });

  it('merges every planned note into its exercise (catalog too), routine -> day -> exercise', async () => {
    const driver = await buildV6Database();
    const repos = await createSqliteRepositories(driver, { seed: false, now: clock });
    const notes = async (id: string) => (await repos.exercises.getById(id))?.notes;
    // fixed note kept first; "Codos pegados" is not repeated; "Pausa abajo" only once; the order
    // is R1 (D1, D2) before R2 whatever the insertion order was
    expect(await notes('seed-squat')).toBe('Codos pegados\nPausa abajo\nSubir de a poco');
    expect(await notes('seed-bench-press')).toBe('Agarre medio\nAgarre cerrado'); // trimmed
    expect(await notes('custom-1')).toBe('Cuidado hombro\nOtra'); // empty fixed note: as is
    expect(await notes('seed-plank')).toBeUndefined(); // blank planned note: nothing
    expect(await notes('custom-2')).toBe('Mi nota'); // a null planned note changes nothing
  });

  it('empties every planned note and keeps the rest of the plan', async () => {
    const driver = await buildV6Database();
    const before = await snapshotTables(driver);
    await createSqliteRepositories(driver, { seed: false, now: clock });
    const after = await snapshotTables(driver);
    expect(after.planned_exercises).toEqual(
      before.planned_exercises.map((r) => ({ ...r, notes: null })),
    );
    const repos = await createSqliteRepositories(driver, { seed: false, now: clock });
    for (const day of ['d1', 'd2', 'd3']) {
      for (const p of (await repos.routines.getDay(day))!.exercises) {
        expect('notes' in p).toBe(false);
      }
    }
  });

  it('changes nothing else: workouts (and planSnapshot), sets, settings, the other exercise columns', async () => {
    const driver = await buildV6Database();
    const before = await snapshotTables(driver);
    await createSqliteRepositories(driver, { seed: false, now: clock });
    const after = await snapshotTables(driver);

    expect(withoutV9Columns(after.workouts)).toEqual(before.workouts); // planSnapshot included
    expect(after.workout_exercises).toEqual(
      before.workout_exercises.map((r) => ({ ...r, note: null })),
    );
    expect(after.workout_sets).toEqual(before.workout_sets);
    expect(after.settings).toEqual(before.settings);
    expect(withoutV8Columns(after.routines)).toEqual(before.routines);
    expect(withoutV8Columns(after.routine_days)).toEqual(before.routine_days);
    expect(after.planned_groups).toEqual(before.planned_groups);
    expect(after.accessory).toEqual(before.accessory);
    const withoutNotes = (rows: Rows) => rows.map((r) => ({ ...r, notes: null }));
    expect(withoutNotes(withoutV8Columns(after.exercises))).toEqual(withoutNotes(before.exercises));
    // the legacy workout note stays where it was, and there is no today's note
    const w1 = (await (
      await createSqliteRepositories(driver, { seed: false, now: clock })
    ).workouts.getById('w1'))!;
    expect(w1.exercises[0]).toMatchObject({ notes: 'copia vieja' });
    expect('note' in w1.exercises[0]!).toBe(false);
  });

  it('keeps the records, summaries, history and previous performance as they were', async () => {
    const repos = await createSqliteRepositories(await buildV6Database(), {
      seed: false,
      now: clock,
    });
    const services = createDomainServices(repos, { now: clock });
    const summary = await services.getWorkoutSummary('w1');
    expect(summary.completedSets).toBe(3);
    expect(summary.volumeKg).toBe(100 * 5 + 105 * 3);
    expect(summary.exercises.map((e) => 'note' in e)).toEqual([false, false]);
    const progress = await services.getExerciseProgress('seed-squat');
    expect(progress.map((p) => [p.workoutId, p.bestWeightKg, p.volumeKg, 'note' in p])).toEqual([
      ['w1', 105, 815, false],
    ]);
    const prev = await services.getPreviousPerformance('seed-squat');
    expect(prev).toMatchObject({ workoutId: 'w1' });
    expect('note' in prev!).toBe(false);
    expect((await repos.workouts.getInProgress())?.id).toBe('w2');
  });

  it('the new column is usable: today note on an old workout, even a finished one', async () => {
    const repos = await createSqliteRepositories(await buildV6Database(), {
      seed: false,
      now: clock,
    });
    await repos.workouts.updateWorkoutExercise('we1', { note: 'hoy bien' });
    const services = createDomainServices(repos, { now: clock });
    expect((await services.getWorkoutSummary('w1')).exercises[0]?.note).toBe('hoy bien');
    expect((await services.getPreviousPerformance('seed-squat'))?.note).toBe('hoy bien');
  });
});
