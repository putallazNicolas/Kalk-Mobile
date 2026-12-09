import {
  WORKOUT_SCOPED_ENTITIES,
  type DataSnapshot,
  type ID,
  type SyncChange,
  type WorkoutDigest,
} from '../contracts';
import { seedAccessoryId } from '../seed';
import { createDomainServices } from '../services';
import { createSqliteRepositories, createSyncStore } from '../sqlite';
import { createSqlJsDriver } from '../testing/sqlJsDriver';
import { computeWorkoutDigest, digestFromSyncRows, type WorkoutDigestInput } from './digest';

const NOW = new Date('2026-12-09T12:00:00.000Z');
const NOW_ISO = NOW.toISOString();
const CHALK = seedAccessoryId('chalk');
const BELT = seedAccessoryId('belt');

type Done = { weightKg?: number; reps?: number; durationSeconds?: number } | null;
interface Spec {
  exerciseId: ID;
  group?: boolean;
  skipped?: boolean;
  note?: string;
  /** One entry per set: values to complete it with, or null to leave it pending. */
  sets: { done: Done; accessoryIds?: ID[] }[];
}

async function setup() {
  const driver = await createSqlJsDriver();
  const repos = await createSqliteRepositories(driver, { now: () => NOW });
  const services = createDomainServices(repos, { now: () => NOW });
  const press = await repos.exercises.create({ name: 'Mi press', muscleGroup: 'chest' });
  const plank = await repos.exercises.create({
    name: 'Mi plancha',
    muscleGroup: 'core',
    trackingType: 'time',
  });
  const carry = await repos.exercises.create({
    name: 'Mi paseo',
    muscleGroup: 'core',
    trackingType: 'time',
    usesLoad: true,
  });
  const curl = await repos.exercises.create({ name: 'Mi curl', muscleGroup: 'biceps' });
  await repos.settings.update({ accessoriesEnabled: true });

  const run = async (
    name: string,
    specs: Spec[],
    options: { finish: boolean; tracked?: boolean; startedAt: string },
  ) => {
    const workout = await repos.workouts.create({
      kind: 'free',
      name,
      startedAt: options.startedAt,
      ...(options.tracked ? { accessoriesTracked: true } : {}),
      groups: specs.some((s) => s.group)
        ? [{ restBetweenExercisesSeconds: 30, restBetweenRoundsSeconds: 90 }]
        : [],
      exercises: specs.map((s) => ({
        exerciseId: s.exerciseId,
        plannedSets: s.sets.length,
        plannedReps: '5',
        plannedSetReps: s.sets.map(() => '5'),
        ...(s.group ? { groupIndex: 0 } : {}),
        sets: s.sets.map((set) => ({
          ...(set.accessoryIds ? { accessoryIds: set.accessoryIds } : {}),
        })),
      })),
    });
    const detail = (await repos.workouts.getById(workout.id))!;
    for (const [i, we] of detail.exercises.entries()) {
      const spec = specs[i]!;
      if (spec.note) await repos.workouts.updateWorkoutExercise(we.id, { note: spec.note });
      if (spec.skipped) await repos.workouts.updateWorkoutExercise(we.id, { skipped: true });
      for (const [j, set] of we.sets.entries()) {
        const done = spec.sets[j]!.done;
        if (done) await services.completeSet(set.id, done);
      }
    }
    if (options.finish) await services.finishWorkout(workout.id);
    return workout.id;
  };

  // reps, a superset (squat + press), timed without and with load, a skipped exercise, notes
  const w1 = await run(
    'Piernas',
    [
      {
        exerciseId: 'seed-squat',
        group: true,
        note: 'pesada',
        sets: [
          { done: { weightKg: 100, reps: 5 } },
          { done: { weightKg: 105, reps: 3 } },
          { done: { weightKg: 60, reps: 8 } },
          { done: null },
        ],
      },
      {
        exerciseId: press.id,
        group: true,
        sets: [{ done: { weightKg: 50, reps: 10 } }, { done: { weightKg: 50, reps: 0 } }],
      },
      {
        exerciseId: plank.id,
        sets: [
          { done: { durationSeconds: 40 } },
          { done: { durationSeconds: 65 } },
          { done: null },
        ],
      },
      {
        exerciseId: carry.id,
        note: 'agarre flojo',
        sets: [
          { done: { durationSeconds: 30, weightKg: 40 } }, // dominated by the next
          { done: { durationSeconds: 45, weightKg: 40 } },
          { done: { durationSeconds: 90, weightKg: 20 } },
          { done: { durationSeconds: 90, weightKg: 20 } }, // identical: counts once
          { done: { durationSeconds: 20, weightKg: 60 } },
        ],
      },
      { exerciseId: curl.id, skipped: true, sets: [{ done: null }, { done: null }] },
    ],
    { finish: true, startedAt: '2026-12-09T10:00:00.000Z' },
  );
  // accessories tracked: combinations, with and without
  const w2 = await run(
    'Con accesorios',
    [
      {
        exerciseId: 'seed-squat',
        sets: [
          { done: { weightKg: 110, reps: 5 }, accessoryIds: [CHALK] },
          { done: { weightKg: 90, reps: 8 }, accessoryIds: [CHALK, BELT] },
          { done: { weightKg: 100, reps: 5 } },
          { done: { weightKg: 112.5, reps: 3 }, accessoryIds: [BELT, CHALK] },
        ],
      },
      {
        exerciseId: plank.id,
        sets: [
          { done: { durationSeconds: 50 }, accessoryIds: [CHALK] },
          { done: { durationSeconds: 70 } },
        ],
      },
    ],
    { finish: true, tracked: true, startedAt: '2026-12-08T10:00:00.000Z' },
  );
  // not finished
  const w3 = await run(
    'En curso',
    [{ exerciseId: 'seed-squat', sets: [{ done: { weightKg: 80, reps: 5 } }, { done: null }] }],
    { finish: false, startedAt: '2026-12-09T11:00:00.000Z' },
  );
  return { driver, repos, services, ids: { w1, w2, w3 }, exercises: { press, plank, carry, curl } };
}

/** The workout's rows from a snapshot, the way the server would hold them. */
function inputFrom(snapshot: DataSnapshot, workoutId: ID): WorkoutDigestInput {
  const workout = snapshot.workouts.find((w) => w.id === workoutId)!;
  const workoutExercises = snapshot.workoutExercises.filter((e) => e.workoutId === workoutId);
  const weIds = new Set(workoutExercises.map((e) => e.id));
  const workoutSets = snapshot.workoutSets.filter((s) => weIds.has(s.workoutExerciseId));
  const setIds = new Set(workoutSets.map((s) => s.id));
  return {
    workout,
    workoutExercises,
    workoutGroups: snapshot.workoutGroups.filter((g) => g.workoutId === workoutId),
    workoutSets,
    workoutSetAccessories: snapshot.workoutSetAccessories.filter((l) => setIds.has(l.workoutSetId)),
    exercises: snapshot.exercises.filter((e) =>
      workoutExercises.some((we) => we.exerciseId === e.id),
    ),
    now: NOW_ISO,
  };
}

describe('computeWorkoutDigest parity with the app statistics', () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  let snapshot: DataSnapshot;
  beforeAll(async () => {
    ctx = await setup();
    snapshot = await ctx.repos.backup.snapshot();
  });

  it.each(['w1', 'w2', 'w3'] as const)('matches getWorkoutSummary: %s', async (key) => {
    const id = ctx.ids[key];
    const summary = await ctx.services.getWorkoutSummary(id);
    const digest = computeWorkoutDigest(inputFrom(snapshot, id));

    expect(digest).toMatchObject({
      workoutId: id,
      kind: summary.workout.kind,
      name: summary.workout.name,
      startedAt: summary.workout.startedAt,
      durationSeconds: summary.durationSeconds,
      completedSets: summary.completedSets,
      totalSets: summary.totalSets,
      volumeKg: summary.volumeKg,
      timedSecondsTotal: summary.timedSecondsTotal,
      exerciseCount: summary.exerciseCount,
      accessoriesTracked: summary.workout.accessoriesTracked === true,
    });
    expect(digest.finishedAt).toBe(summary.workout.finishedAt);
    expect(digest.exercises).toHaveLength(summary.exercises.length);
    for (const [i, expected] of summary.exercises.entries()) {
      const got = digest.exercises[i]!;
      expect(got.workoutExerciseId).toBe(expected.workoutExerciseId);
      expect(got.exerciseId).toBe(expected.exerciseId);
      expect(got.order).toBe(i);
      expect(got.completedSets).toBe(expected.completedSets);
      expect(got.totalSets).toBe(expected.totalSets);
      expect(got.volumeKg).toBe(expected.volumeKg);
      expect(got.skipped).toBe(expected.skipped);
      expect(got.bestSet).toEqual(expected.bestSet);
      expect(got.bestTimeSet).toEqual(expected.bestTimeSet);
      expect(got.durationSecondsTotal).toBe(expected.durationSecondsTotal);
      expect(got.note).toBe(expected.note);
      expect(got.groupLabel).toBe(expected.groupLabel);
    }
  });

  it('matches getExerciseProgress for every exercise of every workout', async () => {
    const exerciseIds = new Set(snapshot.workoutExercises.map((e) => e.exerciseId));
    let compared = 0;
    for (const exerciseId of exerciseIds) {
      const points = await ctx.services.getExerciseProgress(exerciseId);
      for (const point of points) {
        const digest = computeWorkoutDigest(inputFrom(snapshot, point.workoutId));
        const ex = digest.exercises.find((e) => e.exerciseId === exerciseId)!;
        expect(ex.bests.maxWeightKg).toBe(point.bestWeightKg);
        expect(ex.bests.maxE1rmKg).toBe(point.bestE1rmKg);
        expect(ex.volumeKg).toBe(point.volumeKg);
        expect(ex.bestTimeSet).toEqual(point.bestTimeSet);
        expect(ex.note).toBe(point.note);
        compared += 1;
      }
    }
    expect(compared).toBeGreaterThanOrEqual(6);
  });

  it('keeps the non-dominated timed sets (G2-3a): once, longest first', async () => {
    const digest = computeWorkoutDigest(inputFrom(snapshot, ctx.ids.w1));
    const carry = digest.exercises.find((e) => e.exerciseId === ctx.exercises.carry.id)!;
    // (30s, 40kg) is beaten by (45s, 40kg); (90s, 20kg), (45s, 40kg) and (20s, 60kg) all stand
    expect(carry.bests.timedFront).toEqual([
      { durationSeconds: 90, weightKg: 20 },
      { durationSeconds: 45, weightKg: 40 },
      { durationSeconds: 20, weightKg: 60 },
    ]);
    // without load only the longest set is left
    const plank = digest.exercises.find((e) => e.exerciseId === ctx.exercises.plank.id)!;
    expect(plank.bests.timedFront).toEqual([{ durationSeconds: 65 }]);
    // reps exercises have none
    expect(digest.exercises[0]!.bests.timedFront).toEqual([]);
    expect(digest.exercises[0]!.bests.maxWeightKg).toBe(105);
    expect(digest.exercises[1]!.bests.maxWeightKg).toBe(50); // the 0-rep set does not count
  });

  it('byAccessories only when accessories were tracked, by sorted combination', async () => {
    const w1 = computeWorkoutDigest(inputFrom(snapshot, ctx.ids.w1));
    for (const e of w1.exercises) expect('byAccessories' in e).toBe(false);
    const w2 = computeWorkoutDigest(inputFrom(snapshot, ctx.ids.w2));
    const squat = w2.exercises[0]!;
    expect(squat.byAccessories).toEqual(
      [
        { accessoryIds: [], maxWeightKg: 100, maxE1rmKg: expect.any(Number), timedFront: [] },
        {
          accessoryIds: [BELT, CHALK].sort(),
          maxWeightKg: 112.5,
          maxE1rmKg: expect.any(Number),
          timedFront: [],
        },
        { accessoryIds: [CHALK], maxWeightKg: 110, maxE1rmKg: expect.any(Number), timedFront: [] },
      ].sort((a, b) => (a.accessoryIds.join('|') < b.accessoryIds.join('|') ? -1 : 1)),
    );
    const plank = w2.exercises[1]!;
    expect(plank.byAccessories).toEqual(
      [
        { accessoryIds: [], maxWeightKg: 0, maxE1rmKg: 0, timedFront: [{ durationSeconds: 70 }] },
        {
          accessoryIds: [CHALK],
          maxWeightKg: 0,
          maxE1rmKg: 0,
          timedFront: [{ durationSeconds: 50 }],
        },
      ].sort((a, b) => (a.accessoryIds.join('|') < b.accessoryIds.join('|') ? -1 : 1)),
    );
    expect(w2.accessoriesTracked).toBe(true);
  });

  it('an unfinished workout has no finishedAt and its duration runs to "now"', async () => {
    const digest = computeWorkoutDigest(inputFrom(snapshot, ctx.ids.w3));
    expect(digest.finishedAt).toBeUndefined();
    expect(digest.durationSeconds).toBe(3600);
    const input = inputFrom(snapshot, ctx.ids.w3);
    delete input.now;
    expect(computeWorkoutDigest(input).durationSeconds).toBe(0);
  });

  it('round-trips through JSON unchanged', () => {
    for (const id of Object.values(ctx.ids)) {
      const digest = computeWorkoutDigest(inputFrom(snapshot, id));
      expect(JSON.parse(JSON.stringify(digest)) as WorkoutDigest).toEqual(digest);
    }
  });
});

describe('digestFromSyncRows (the server) equals computeWorkoutDigest', () => {
  it('rebuilds the same digest from what readPending produces', async () => {
    const ctx = await setup();
    const snapshot = await ctx.repos.backup.snapshot();
    const store = createSyncStore(ctx.driver);
    const changes = await store.readPending(5000);

    // every history row carries its workoutId, and the grouping by it is what the server uses
    const scoped = new Set<string>(WORKOUT_SCOPED_ENTITIES);
    for (const c of changes) {
      if (c.entity === 'workout' || scoped.has(c.entity)) {
        expect(c.workoutId).toEqual(expect.any(String));
      } else {
        expect(c.workoutId).toBeUndefined();
      }
    }
    const byWorkout = new Map<ID, SyncChange[]>();
    for (const c of changes.filter((c) => c.workoutId !== undefined)) {
      byWorkout.set(c.workoutId!, [...(byWorkout.get(c.workoutId!) ?? []), c]);
    }
    const exerciseRows = changes.filter((c) => c.entity === 'exercise');
    expect(byWorkout.size).toBe(3);

    for (const id of Object.values(ctx.ids)) {
      const rows = [...(byWorkout.get(id) ?? []), ...exerciseRows].map((c) => ({
        entity: c.entity,
        payload: JSON.parse(JSON.stringify(c.payload)) as Record<string, unknown> | null,
      }));
      const fromRows = digestFromSyncRows(rows, { now: NOW_ISO });
      expect(fromRows).toEqual(computeWorkoutDigest(inputFrom(snapshot, id)));
    }
  });

  it('knows the usesLoad of catalog exercises that were never uploaded', async () => {
    const ctx = await setup();
    const store = createSyncStore(ctx.driver);
    const farmer = await ctx.repos.workouts.create({
      kind: 'free',
      name: 'Carry',
      startedAt: '2026-12-09T09:00:00.000Z',
      exercises: [
        {
          exerciseId: 'seed-farmer-walk',
          plannedSets: 1,
          plannedReps: '1',
          plannedSetReps: ['1'],
          sets: [{}],
        },
      ],
    });
    const detail = (await ctx.repos.workouts.getById(farmer.id))!;
    await ctx.services.completeSet(detail.exercises[0]!.sets[0]!.id, {
      durationSeconds: 60,
      weightKg: 32,
    });
    const rows = (await store.readPending(5000))
      .filter((c) => c.workoutId === farmer.id)
      .map((c) => ({ entity: c.entity, payload: c.payload }));
    const digest = digestFromSyncRows(rows)!; // no exercise rows at all
    expect(digest.exercises[0]!.bestTimeSet).toEqual({ durationSeconds: 60, weightKg: 32 });
  });

  it('is null without a live workout row, and ignores tombstones and soft-deleted rows', async () => {
    const ctx = await setup();
    const changes = await createSyncStore(ctx.driver).readPending(5000);
    const rows = changes
      .filter((c) => c.workoutId === ctx.ids.w1)
      .map((c) => ({ entity: c.entity, payload: c.payload }));
    expect(digestFromSyncRows([])).toBeNull();
    expect(digestFromSyncRows(rows.filter((r) => r.entity !== 'workout'))).toBeNull();
    expect(
      digestFromSyncRows(
        rows.map((r) =>
          r.entity === 'workout' ? { ...r, payload: { ...r.payload, deletedAt: NOW_ISO } } : r,
        ),
      ),
    ).toBeNull();
    expect(
      digestFromSyncRows(rows.map((r) => (r.entity === 'workout' ? { ...r, payload: null } : r))),
    ).toBeNull();
  });
});

describe('readPending: workoutId and local-only fields', () => {
  it('fills workoutId on workout and history rows, omits it for a tombstone whose parent is gone', async () => {
    const ctx = await setup();
    const store = createSyncStore(ctx.driver);
    await store.markSent(await store.readPending(5000));
    await ctx.repos.workouts.discard(ctx.ids.w3);
    const changes = await store.readPending(5000);
    const workout = changes.find((c) => c.entity === 'workout' && c.id === ctx.ids.w3)!;
    expect(workout.workoutId).toBe(ctx.ids.w3);
    expect(workout.payload).toBeNull(); // physically deleted: a tombstone, still with its own id
    const sets = changes.filter((c) => c.entity === 'workoutSet');
    expect(sets.length).toBeGreaterThan(0);
    for (const set of sets) {
      expect(set.payload).toBeNull();
      expect(set.workoutId).toBeUndefined(); // parent gone: allowed by the contract
    }
  });

  it('never sends onlyInAccount', async () => {
    const ctx = await setup();
    await ctx.driver.run('ALTER TABLE workouts ADD COLUMN "onlyInAccount" INTEGER');
    await ctx.driver.run('UPDATE workouts SET "onlyInAccount" = 1 WHERE "id" = ?', [ctx.ids.w1]);
    const store = createSyncStore(ctx.driver);
    const changes = await store.readPending(5000);
    const payload = changes.find((c) => c.entity === 'workout' && c.id === ctx.ids.w1)!.payload!;
    expect('onlyInAccount' in payload).toBe(false);
    for (const c of changes) expect(JSON.stringify(c)).not.toContain('onlyInAccount');
  });
});
