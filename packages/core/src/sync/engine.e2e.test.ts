/**
 * End to end: the real sync engine and SQLite stores against the real Worker (apps/api) running
 * locally with workerd and a local D1. Runs in the root `npm test` and in CI.
 */
import { createDomainServices } from '../services';
import { DEADLIFT, SQUAT, TOTAL, fillAccount } from '../testing/historyBuilder';
import { digestsOf } from './digestRepo';
import type { FetchLike } from './engine';
import { ManualClock, phone, settle, type Client } from '../testing/syncHarness';
import { startWorker, type RunningWorker } from '../testing/workerHarness';

jest.setTimeout(180_000);

let worker: RunningWorker;
const EMAILS = ['one@e2e.test', 'two@e2e.test', 'three@e2e.test', 'four@e2e.test', 'five@e2e.test'];

beforeAll(async () => {
  worker = await startWorker(EMAILS);
});
afterAll(async () => {
  await worker?.stop();
});

type Cut = 'cut-before' | 'cut-after' | undefined;
interface Wire {
  baseUrl: string;
  fetch: FetchLike;
  /** Decides per request (1-based count of /sync requests) whether the network drops it. */
  cut: (path: string, n: number) => Cut;
  requests: string[];
}

/** The real network with a switch to drop requests before or after the server handled them. */
function wire(): Wire {
  const w: Wire = {
    baseUrl: worker.baseUrl,
    cut: () => undefined,
    requests: [],
    fetch: async (url, init) => {
      const path = url.replace(worker.baseUrl, '');
      w.requests.push(path);
      const n = w.requests.filter((p) => p.startsWith('/sync')).length;
      const cut = path.startsWith('/sync') ? w.cut(path, n) : undefined;
      if (cut === 'cut-before') throw new Error('network down');
      const res = await worker.fetch(url, init);
      if (cut === 'cut-after') throw new Error('connection lost');
      return res;
    },
  };
  return w;
}

/** A finished workout with one exercise and two sets (4 rows in the outbox). */
const finishedWorkout = async (c: Client, i: number) => {
  const workout = await c.repos.workouts.create({
    kind: 'free',
    name: `Entreno ${i}`,
    startedAt: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(),
    exercises: [
      {
        exerciseId: 'seed-squat',
        plannedSets: 2,
        plannedReps: '5',
        plannedSetReps: ['5', '5'],
        sets: [{}, {}],
      },
    ],
  });
  await c.repos.workouts.update(workout.id, {
    finishedAt: new Date(Date.UTC(2026, 0, 1 + i, 1)).toISOString(),
  });
};

const names = async (c: Client) =>
  (await c.repos.routines.list({ includeArchived: true })).map((r) => r.name).sort();

describe('sync engine against the real Worker', () => {
  it('first login, a second phone, offline edits on both and a deletion all converge', async () => {
    const clock = new ManualClock();
    const a = await phone(wire(), clock);
    const routine = await a.repos.routines.create({ name: 'Base' });
    const day = await a.repos.routines.addDay(routine.id, { name: 'Día 1' });
    const doomed = await a.repos.routines.create({ name: 'Borrar' });
    await a.engine.login(await worker.login('one@e2e.test', 'dev-a'));
    expect(a.engine.getSnapshot()).toMatchObject({ status: 'todoSubido', pending: 0 });

    const b = await phone(wire(), clock);
    await b.repos.routines.create({ name: 'Mi otra' });
    await b.engine.login(await worker.login('one@e2e.test', 'dev-b'));
    await a.engine.syncNow();
    expect(await names(a)).toEqual(['Base', 'Borrar', 'Mi otra']);
    expect(await names(b)).toEqual(['Base', 'Borrar', 'Mi otra']);
    expect((await b.repos.routines.getDay(day.id))?.name).toBe('Día 1');

    // both phones offline: separate edits, and the same row edited by both (B edits last)
    a.network.set(false);
    b.network.set(false);
    await a.repos.routines.create({ name: 'Solo A' });
    await b.repos.routines.create({ name: 'Solo B' });
    await a.repos.routines.update(routine.id, { name: 'Base en A' });
    await new Promise((resolve) => globalThis.setTimeout(resolve, 20));
    await b.repos.routines.update(routine.id, { name: 'Base en B' });
    await a.repos.routines.delete(doomed.id);
    expect(a.engine.getSnapshot().status === 'sinSeñal' || (await a.engine.refresh()).status).toBe(
      'sinSeñal',
    );
    b.network.set(true);
    a.network.set(true);
    await settle();
    await b.engine.syncNow();
    await a.engine.syncNow();
    await b.engine.syncNow();

    const expected = ['Base en B', 'Mi otra', 'Solo A', 'Solo B'];
    expect(await names(a)).toEqual(expected);
    expect(await names(b)).toEqual(expected);
    expect(await b.repos.routines.getById(doomed.id)).toBeNull();
    expect(await a.store.pendingCount()).toBe(0);
    expect(await b.store.pendingCount()).toBe(0);
  });

  it('a cut that loses the answer of a push is retried without duplicating anything', async () => {
    const clock = new ManualClock();
    const w = wire();
    const a = await phone(w, clock, { backoffMs: [10] });
    await a.engine.login(await worker.login('two@e2e.test', 'dev-a'));
    await a.engine.start();
    for (let i = 0; i < 3; i++) await a.repos.routines.create({ name: `R${i}` });
    // the Worker stores the first two pushes, but the phone never hears back
    const before = w.requests.filter((p) => p.startsWith('/sync')).length;
    w.cut = (path, n) =>
      path.startsWith('/sync/push') && n <= before + 2 ? 'cut-after' : undefined;
    a.engine.onForeground();
    await settle();
    await new Promise((resolve) => globalThis.setTimeout(resolve, 300)); // the real Worker answers
    expect(a.engine.getSnapshot().pending).toBeGreaterThan(0);
    await clock.advance(10);
    await new Promise((resolve) => globalThis.setTimeout(resolve, 300));
    await clock.advance(10);
    await new Promise((resolve) => globalThis.setTimeout(resolve, 300));
    await a.engine.syncNow();
    expect(a.engine.getSnapshot()).toMatchObject({ status: 'todoSubido', pending: 0 });
    a.engine.stop();

    // a fresh phone sees each routine exactly once
    const b = await phone(wire(), clock);
    await b.engine.login(await worker.login('two@e2e.test', 'dev-b'));
    expect(await names(b)).toEqual(['R0', 'R1', 'R2']);
  });

  it('the app closed in the middle of the first login resumes and finishes, with no duplicates', async () => {
    const clock = new ManualClock();
    const w = wire();
    const a = await phone(w, clock, { batchSize: 4 });
    for (let i = 0; i < 3; i++) await finishedWorkout(a, i);
    for (let i = 0; i < 8; i++) await a.repos.routines.create({ name: `R${i}` });
    const total = await a.store.pendingCount();
    w.cut = (path, n) => (path.startsWith('/sync/push') && n >= 4 ? 'cut-before' : undefined);
    await a.engine.login(await worker.login('three@e2e.test', 'dev-a'));
    const left = await a.store.pendingCount();
    expect(left).toBeGreaterThan(0);
    expect(left).toBeLessThan(total);

    // closed and reopened: same database and tokens, new engine, network back
    const reopened = await phone(wire(), clock, {
      driver: a.driver,
      tokens: a.tokens,
      batchSize: 4,
    });
    const unsent = (await a.store.workoutUploadCounts()).pending;
    expect(unsent).toBeGreaterThan(0);
    await reopened.engine.start();
    expect(reopened.engine.getSnapshot().firstUpload).toEqual({ sent: 3 - unsent, total: 3 });
    await reopened.engine.syncNow();
    expect(reopened.engine.getSnapshot()).toMatchObject({ status: 'todoSubido', pending: 0 });
    reopened.engine.stop();

    const b = await phone(wire(), clock);
    await b.engine.login(await worker.login('three@e2e.test', 'dev-b'));
    expect(await names(b)).toEqual(Array.from({ length: 8 }, (_, i) => `R${i}`));
    // every routine has its single week on the other side too
    const weeks = (await b.repos.backup.snapshot()).routineWeeks ?? [];
    expect(weeks).toHaveLength(8);
  });

  it('refreshes an invalid access token with the real /auth/refresh and keeps syncing', async () => {
    const clock = new ManualClock();
    const w = wire();
    const a = await phone(w, clock);
    const session = await worker.login('four@e2e.test', 'dev-a');
    await a.engine.login(session);
    a.tokens.session = { ...session, accessToken: 'not-a-real-token' };
    await a.repos.routines.create({ name: 'Después' });
    await a.engine.syncNow();
    expect(a.engine.getSnapshot()).toMatchObject({ status: 'todoSubido', pending: 0 });
    expect(w.requests).toContain('/auth/refresh');
    expect(a.tokens.session?.refreshToken).not.toBe(session.refreshToken);

    // logout with nothing pending wipes the phone (the data is in the account)
    expect(await a.engine.logout()).toEqual({ loggedOut: true, pending: 0 });
    expect(await names(a)).toEqual([]);
  });
});

describe('bootstrap against the real Worker', () => {
  it('an empty phone gets 4 workouts complete and 196 as digests, and opens an old one with signal', async () => {
    const clock = new ManualClock();
    const a = await phone(wire(), clock);
    const curl = await a.repos.exercises.create({ name: 'Mi curl', muscleGroup: 'biceps' });
    const plank = await a.repos.exercises.create({
      name: 'Mi plancha',
      muscleGroup: 'core',
      trackingType: 'time',
    });
    const ids = await fillAccount(a, { curl: curl.id, plank: plank.id });
    await a.engine.login(await worker.login('five@e2e.test', 'dev-a'));
    expect(await a.store.pendingCount()).toBe(0);

    const w = wire();
    const b = await phone(w, clock);
    await b.engine.login(await worker.login('five@e2e.test', 'dev-b'));
    const finished = await b.repos.workouts.listFinished();
    expect(finished).toHaveLength(TOTAL);
    const marked = finished.filter((x) => x.onlyInAccount === true);
    expect(marked).toHaveLength(TOTAL - 4);
    expect(
      finished
        .filter((x) => x.onlyInAccount !== true)
        .map((x) => x.id)
        .sort(),
    ).toEqual(ids.slice(-4).sort());
    expect((await digestsOf(b.repos)!.all()).size).toBe(TOTAL - 4);
    expect(await b.store.pendingCount()).toBe(0);
    expect(b.engine.getSnapshot()).toMatchObject({ status: 'todoSubido', pending: 0 });
    expect((await b.store.getState()).bootstrap).toBeUndefined();

    // the Worker's digests give the same numbers as the phone that has everything, offline
    b.network.set(false);
    const full = createDomainServices(a.repos);
    const light = createDomainServices(b.repos);
    for (const exerciseId of [SQUAT, DEADLIFT, curl.id, plank.id]) {
      const strip = (points: Awaited<ReturnType<typeof full.getExerciseProgress>>) =>
        points.map(({ sets: _sets, fromDigest: _fromDigest, ...point }) => point);
      expect(strip(await light.getExerciseProgress(exerciseId))).toEqual(
        strip(await full.getExerciseProgress(exerciseId)),
      );
    }
    for (const id of ids.slice(-4)) {
      expect((await light.getWorkoutSummary(id)).personalRecords).toEqual(
        (await full.getWorkoutSummary(id)).personalRecords,
      );
    }
    const previous = await light.getPreviousPerformance(curl.id);
    expect(previous).toMatchObject({ fromDigest: true, note: 'sin dolor' });
    expect(await b.engine.downloadWorkout(ids[10]!)).toBe('offline');

    // with signal the old workout comes complete and editable
    b.network.set(true);
    expect(await b.engine.downloadWorkout(ids[10]!)).toBe('downloaded');
    expect(w.requests).toContain(`/sync/workouts/${ids[10]}`);
    const detail = (await b.repos.workouts.getById(ids[10]!))!;
    expect(detail.onlyInAccount).toBeUndefined();
    expect(detail.exercises.length).toBeGreaterThan(0);
    await b.repos.workouts.updateSet(detail.exercises[0]!.sets[0]!.id, { weightKg: 31.5 });
    await b.engine.syncNow();
    await a.engine.syncNow();
    expect((await a.repos.workouts.getById(ids[10]!))!.exercises[0]!.sets[0]!.weightKg).toBe(31.5);
  });
});
