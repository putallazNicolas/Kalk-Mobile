import {
  FREE_WORKOUTS_WITHOUT_ACCOUNT,
  WorkoutOnlyInAccountError,
  type AuthSession,
  type ExerciseProgressPoint,
  type ID,
  type PersonalRecord,
} from '../contracts';
import { createDomainServices } from '../services';
import { FakeSyncServer } from '../testing/fakeSyncServer';
import { ManualClock, phone, settle, type Client } from '../testing/syncHarness';
import {
  CHALK,
  DEADLIFT,
  SQUAT,
  TOTAL,
  fillAccount,
  logWorkout,
  type ExerciseIds,
} from '../testing/historyBuilder';
import { digestsOf } from './digestRepo';

jest.setTimeout(180_000);

interface World {
  clock: ManualClock;
  server: FakeSyncServer;
  a: Client;
  session: AuthSession;
  ids: ID[];
  ex: ExerciseIds;
}

let world: World;

beforeAll(async () => {
  const clock = new ManualClock();
  const server = new FakeSyncServer(clock);
  const a = await phone(server, clock);
  const curl = await a.repos.exercises.create({ name: 'Mi curl', muscleGroup: 'biceps' });
  const plank = await a.repos.exercises.create({
    name: 'Mi plancha',
    muscleGroup: 'core',
    trackingType: 'time',
  });
  const ex = { curl: curl.id, plank: plank.id };
  const ids = await fillAccount(a, ex);
  const session = server.createSession('a@x.com');
  await a.engine.login(session);
  expect(await a.store.pendingCount()).toBe(0);
  world = { clock, server, a, session, ids, ex };
});

/** An empty phone of the same account, after its bootstrap. */
async function emptyPhone(options: { pullLimit?: number } = {}): Promise<Client> {
  const { clock, server } = world;
  const b = await phone(server, clock, options);
  await b.engine.login(server.createSession('a@x.com'));
  return b;
}

const progress = async (c: Client, exerciseId: ID) =>
  (await createDomainServices(c.repos).getExerciseProgress(exerciseId)).map(
    ({ sets: _sets, fromDigest: _fromDigest, ...point }: ExerciseProgressPoint) => point,
  );

const recordsKey = (r: PersonalRecord) => JSON.stringify(r);
const recordsOf = async (c: Client, workoutId: ID) =>
  (await createDomainServices(c.repos).getWorkoutSummary(workoutId)).personalRecords
    .map(recordsKey)
    .sort();

const state = (c: Client) => c.store.getState();
const markedOf = async (c: Client) =>
  (await c.repos.workouts.listFinished()).filter((w) => w.onlyInAccount === true);

describe('bootstrap of an empty phone', () => {
  it('keeps 4 workouts complete and 196 as digests, with nothing to upload', async () => {
    const b = await emptyPhone();
    const finished = await b.repos.workouts.listFinished();
    expect(finished).toHaveLength(TOTAL);
    const marked = finished.filter((w) => w.onlyInAccount === true);
    expect(marked).toHaveLength(TOTAL - 4);
    const complete = finished.filter((w) => w.onlyInAccount !== true);
    expect(complete.map((w) => w.id).sort()).toEqual(world.ids.slice(-4).sort());
    for (const w of complete) {
      expect((await b.repos.workouts.getById(w.id))!.exercises.length).toBeGreaterThan(0);
    }
    for (const w of marked.slice(0, 5)) {
      expect((await b.repos.workouts.getById(w.id))!.exercises).toHaveLength(0);
    }
    expect((await digestsOf(b.repos)!.all()).size).toBe(TOTAL - 4);
    expect(await b.store.pendingCount()).toBe(0); // marks and digests never enter the outbox
    const s = await state(b);
    expect(s.since).toBeGreaterThan(0);
    expect(s.bootstrap).toBeUndefined();
    expect(b.engine.getSnapshot()).toMatchObject({ status: 'todoSubido', pending: 0 });
    expect(b.engine.getSnapshot().bootstrap).toBeUndefined();
    // the account is still whole and nothing the phone did changed it
    expect(
      world.server.rowsOf(world.session.user.id).filter((r) => r.entity === 'workout'),
    ).toHaveLength(TOTAL);
  });

  it('offline, Progreso, records and Anterior match the phone that has everything', async () => {
    const b = await emptyPhone();
    b.network.set(false);
    for (const exerciseId of [SQUAT, DEADLIFT, world.ex.curl, world.ex.plank]) {
      const full = await progress(world.a, exerciseId);
      expect(full.length).toBeGreaterThan(0);
      expect(await progress(b, exerciseId)).toEqual(full);
    }
    // records of the 4 complete workouts compare against 196 digests
    for (const id of world.ids.slice(-4)) {
      expect(await recordsOf(b, id)).toEqual(await recordsOf(world.a, id));
    }
    const deadliftRecords = await recordsOf(b, world.ids[TOTAL - 1]!);
    expect(deadliftRecords.join()).toContain('"type":"weight"');
    const combination = (await recordsOf(b, world.ids[TOTAL - 2]!)).join();
    expect(combination).toContain(CHALK); // the "con magnesio" record, from digest byAccessories
    expect(await recordsOf(b, world.ids[TOTAL - 1]!)).toEqual(
      expect.arrayContaining([expect.stringContaining('"type":"time"')]),
    );

    // Anterior of an exercise whose last session is only in the account
    const services = createDomainServices(b.repos);
    const full = (await createDomainServices(world.a.repos).getPreviousPerformance(world.ex.curl))!;
    const previous = (await services.getPreviousPerformance(world.ex.curl))!;
    expect(previous.fromDigest).toBe(true);
    expect(previous).toMatchObject({
      workoutId: full.workoutId,
      date: full.date,
      note: 'sin dolor',
    });
    expect(previous.sets).toEqual([{ setIndex: 1, weightKg: 49, reps: 10 }]);
    expect(full.sets.length).toBe(2);
    // the history and the week come from digests as well
    const recent = await services.getRecentWorkouts(TOTAL);
    const recentFull = await createDomainServices(world.a.repos).getRecentWorkouts(TOTAL);
    expect(
      recent.map((r) => [r.workout.id, r.durationSeconds, r.volumeKg, r.completedSets]),
    ).toEqual(
      recentFull.map((r) => [r.workout.id, r.durationSeconds, r.volumeKg, r.completedSets]),
    );
    expect(await services.countCompletedSets(world.ex.curl)).toBe(
      await createDomainServices(world.a.repos).countCompletedSets(world.ex.curl),
    );
    const exportFile = await services.exportAllData();
    expect(exportFile.data.workouts).toHaveLength(4); // the cloud-only ones stay out
    expect(exportFile.version).toBe(9);
  });

  it('opens an old workout: with signal it is downloaded and editable, without it comes from the digest', async () => {
    const b = await emptyPhone();
    const id = world.ids[10]!;
    const services = createDomainServices(b.repos);
    const full = await createDomainServices(world.a.repos).getWorkoutSummary(id);

    b.network.set(false);
    expect(await b.engine.downloadWorkout(id)).toBe('offline');
    const fromDigest = await services.getWorkoutSummary(id);
    expect(fromDigest.fromDigest).toBe(true);
    expect(fromDigest).toMatchObject({
      durationSeconds: full.durationSeconds,
      completedSets: full.completedSets,
      totalSets: full.totalSets,
      volumeKg: full.volumeKg,
      exerciseCount: full.exerciseCount,
      personalRecords: [],
    });
    expect(fromDigest.exercises.map((e) => e.exerciseName)).toEqual(
      full.exercises.map((e) => e.exerciseName),
    );
    expect((await state(b)).bootstrap).toBeUndefined();
    expect((await b.repos.workouts.getById(id))!.onlyInAccount).toBe(true); // mark and digest stay

    // read-only until it is downloaded
    await expect(services.finishWorkout(id)).rejects.toBeInstanceOf(WorkoutOnlyInAccountError);
    await expect(b.repos.workouts.update(id, { name: 'otro' })).rejects.toBeInstanceOf(
      WorkoutOnlyInAccountError,
    );
    await expect(b.repos.workouts.softDelete(id)).rejects.toBeInstanceOf(WorkoutOnlyInAccountError);
    await expect(b.repos.workouts.addWorkoutExercises(id, [])).rejects.toBeInstanceOf(
      WorkoutOnlyInAccountError,
    );
    await expect(
      services.changeTrackingType(world.ex.curl, { trackingType: 'time' }),
    ).rejects.toBeInstanceOf(WorkoutOnlyInAccountError);
    await expect(services.addExercisesToWorkout(id, [SQUAT])).rejects.toBeInstanceOf(
      WorkoutOnlyInAccountError,
    );

    b.network.set(true);
    expect(await b.engine.downloadWorkout(id)).toBe('downloaded');
    expect(await b.engine.downloadWorkout(id)).toBe('alreadyLocal');
    expect(await b.store.workoutLocalState(id)).toBe('complete');
    expect(await digestsOf(b.repos)!.get(id)).toBeNull();
    const downloaded = await services.getWorkoutSummary(id);
    expect(downloaded.fromDigest).toBeUndefined();
    expect(downloaded.completedSets).toBe(full.completedSets);
    expect(downloaded.personalRecords).toEqual(full.personalRecords);
    const detail = (await b.repos.workouts.getById(id))!;
    expect(detail.onlyInAccount).toBeUndefined();
    await b.repos.workouts.updateWorkoutExercise(detail.exercises[0]!.id, { note: 'editado' });
    expect(await b.engine.downloadWorkout('no-such-workout')).toBe('notFound');
    expect(await b.store.pendingCount()).toBeGreaterThan(0); // only the edit
  });

  it('an edit made on a just-downloaded workout reaches the other phone', async () => {
    const b = await emptyPhone();
    const id = world.ids[20]!;
    expect(await b.engine.downloadWorkout(id)).toBe('downloaded');
    const set = (await b.repos.workouts.getById(id))!.exercises[0]!.sets[0]!;
    await b.repos.workouts.updateSet(set.id, { weightKg: 123.5 });
    await b.engine.syncNow();
    expect(await b.store.pendingCount()).toBe(0);
    await world.a.engine.syncNow();
    const seen = (await world.a.repos.workouts.getById(id))!.exercises[0]!.sets[0]!;
    expect(seen.weightKg).toBe(123.5);
    // put it back so later tests see the original numbers
    await world.a.repos.workouts.updateSet(set.id, { weightKg: set.weightKg ?? 60 });
    await world.a.engine.syncNow();
  });

  it('an incremental pull that touches a workout only in the account downloads it complete', async () => {
    const b = await emptyPhone();
    const id = world.ids[100]!;
    expect(await b.store.workoutLocalState(id)).toBe('onlyInAccount');
    const set = (await world.a.repos.workouts.getById(id))!.exercises[0]!.sets[0]!;
    await world.a.repos.workouts.updateSet(set.id, { weightKg: 77.5 });
    await world.a.engine.syncNow();
    await b.engine.syncNow();
    expect(world.server.requests.some((r) => r.path === `/sync/workouts/${id}`)).toBe(true);
    expect(await b.store.workoutLocalState(id)).toBe('complete');
    expect((await b.repos.workouts.getById(id))!.exercises[0]!.sets[0]!.weightKg).toBe(77.5);
    expect(await digestsOf(b.repos)!.get(id)).toBeNull();
    expect(await b.store.pendingCount()).toBe(0);
    // the other workouts stayed as digests
    expect(await markedOf(b)).toHaveLength(TOTAL - 5);
    await world.a.repos.workouts.updateSet(set.id, { weightKg: set.weightKg ?? 60 });
    await world.a.engine.syncNow();
  });

  it('resumes an interrupted bootstrap from its stored cursor', async () => {
    const { clock, server } = world;
    const first = await phone(server, clock, { pullLimit: 100 });
    const bootstrapRequests = () =>
      server.requests.filter((r) => r.path.startsWith('/sync/bootstrap'));
    const before = bootstrapRequests().length;
    server.cut = (request) =>
      request.path.startsWith('/sync/bootstrap') && bootstrapRequests().length - before === 3
        ? 'cut-before'
        : undefined;
    await first.engine.login(server.createSession('a@x.com'));
    server.cut = () => undefined;

    const mid = await state(first);
    expect(mid.bootstrap).toBeDefined();
    expect(mid.bootstrap!.cursor).toBeDefined();
    expect(mid.since).toBe(0);
    expect(first.engine.getSnapshot().bootstrap).toMatchObject({ total: TOTAL });
    expect(first.engine.getSnapshot().bootstrap!.received).toBeGreaterThan(0);
    expect(first.engine.getSnapshot().bootstrap!.received).toBeLessThan(TOTAL);

    // the app is closed and opened again: same database, a new engine
    const reopened = await phone(server, clock, {
      pullLimit: 100,
      driver: first.driver,
      tokens: first.tokens,
    });
    await reopened.engine.syncNow();
    const mine = bootstrapRequests().slice(before);
    const cursors = mine.map((r) => /cursor=([^&]+)/.exec(r.path)?.[1]);
    expect(cursors[0]).toBeUndefined(); // only the very first page starts from the top
    expect(cursors.slice(1).every((c) => c !== undefined)).toBe(true);
    expect(cursors[3]).toBe(cursors[2]); // the page that was cut is asked again, not restarted

    const finished = await reopened.repos.workouts.listFinished();
    expect(finished).toHaveLength(TOTAL);
    expect(finished.filter((w) => w.onlyInAccount === true)).toHaveLength(TOTAL - 4);
    expect((await digestsOf(reopened.repos)!.all()).size).toBe(TOTAL - 4);
    expect((await state(reopened)).bootstrap).toBeUndefined();
    expect(await progress(reopened, SQUAT)).toEqual(await progress(world.a, SQUAT));
  });

  it('logout refuses with changes pending; force wipes the phone to a fresh install', async () => {
    const b = await emptyPhone();
    const deviceId = (await state(b)).deviceId;
    b.network.set(false);
    const id = world.ids[TOTAL - 1]!;
    const set = (await b.repos.workouts.getById(id))!.exercises[0]!.sets[0]!;
    await b.repos.workouts.updateSet(set.id, { weightKg: 1 });
    const pending = await b.store.pendingCount();
    expect(pending).toBeGreaterThan(0);

    expect(await b.engine.logout()).toEqual({ loggedOut: false, pending });
    expect(b.tokens.session).not.toBeNull();
    expect(await b.repos.workouts.listFinished()).toHaveLength(TOTAL);
    expect((await digestsOf(b.repos)!.all()).size).toBe(TOTAL - 4);

    expect(await b.engine.logout({ force: true })).toEqual({ loggedOut: true, pending });
    expect(b.tokens.session).toBeNull();
    expect(await b.repos.workouts.listFinished()).toHaveLength(0);
    expect(await b.repos.workouts.getInProgress()).toBeNull();
    expect((await digestsOf(b.repos)!.all()).size).toBe(0);
    expect(await b.store.pendingCount()).toBe(0);
    expect(await b.repos.routines.list({ includeArchived: true })).toHaveLength(0);
    expect((await b.repos.exercises.list()).some((e) => e.id === SQUAT)).toBe(true); // the catalog seed is back
    expect((await b.repos.exercises.list()).some((e) => e.id === world.ex.curl)).toBe(false);
    expect(await state(b)).toMatchObject({
      accountId: '',
      since: 0,
      deviceId,
      workoutsWithoutAccount: FREE_WORKOUTS_WITHOUT_ACCOUNT,
    });
    expect((await state(b)).bootstrap).toBeUndefined();
    // the account kept everything
    expect(
      world.server.rowsOf(world.session.user.id).filter((r) => r.entity === 'workout'),
    ).toHaveLength(TOTAL);
  });

  it('a phone with its own data logs into an account with data: merged, nothing lost', async () => {
    const { clock, server } = world;
    const c = await phone(server, clock);
    const own1 = await logWorkout(c, 500, {
      exercises: [{ exerciseId: SQUAT, sets: [{ weightKg: 70, reps: 5 }] }],
    });
    const own2 = await logWorkout(c, 501, {
      exercises: [{ exerciseId: SQUAT, sets: [{ weightKg: 72, reps: 5 }] }],
    });
    const routine = await c.repos.routines.create({ name: 'Mi rutina' });
    await c.engine.login(server.createSession('a@x.com'));

    const finished = await c.repos.workouts.listFinished();
    expect(finished).toHaveLength(TOTAL + 2);
    expect(finished.filter((w) => w.onlyInAccount === true)).toHaveLength(TOTAL - 4);
    for (const id of [own1, own2]) {
      const detail = (await c.repos.workouts.getById(id))!;
      expect(detail.onlyInAccount).toBeUndefined();
      expect(detail.exercises).toHaveLength(1);
      expect(detail.ownerId).toBe(world.session.user.id);
    }
    expect(await c.store.pendingCount()).toBe(0);
    expect(c.engine.getSnapshot().merged).toEqual({ phoneWorkouts: 2, accountWorkouts: TOTAL });
    expect((await state(c)).merged).toEqual({ phoneWorkouts: 2, accountWorkouts: TOTAL });
    await c.engine.acknowledgeMerged();
    expect(c.engine.getSnapshot().merged).toBeUndefined();
    expect((await state(c)).merged).toBeUndefined();
    const rows = server.rowsOf(world.session.user.id);
    expect(rows.filter((r) => r.entity === 'workout' && r.payload !== null)).toHaveLength(
      TOTAL + 2,
    );
    expect(rows.some((r) => r.entity === 'routine' && r.id === routine.id)).toBe(true);
    // the other phone sees the new workouts too
    await world.a.engine.syncNow();
    expect((await world.a.repos.workouts.listFinished()).length).toBe(TOTAL + 2);
  });
});

describe('marks of the account flow', () => {
  it('pendingAccountGate and welcomeSeen are stored locally, survive a reopening, and a wipe resets them', async () => {
    const { clock, server } = world;
    const c = await phone(server, clock);
    expect(c.engine.getSnapshot()).toMatchObject({ guestWorkoutsUsed: 0 });
    await c.engine.setPendingAccountGate(true);
    await c.engine.markWelcomeSeen();
    c.engine.onWorkoutStarted();
    await settle();
    await c.engine.refresh();
    expect(c.engine.getSnapshot()).toMatchObject({
      pendingAccountGate: true,
      welcomeSeen: true,
      guestWorkoutsUsed: 1,
    });

    const reopened = await phone(server, clock, { driver: c.driver, tokens: c.tokens });
    await reopened.engine.refresh();
    expect(reopened.engine.getSnapshot()).toMatchObject({
      pendingAccountGate: true,
      welcomeSeen: true,
    });
    // nothing of this reaches the account's rows
    await reopened.engine.login(server.createSession('a@x.com'));
    const snap = reopened.engine.getSnapshot();
    expect(snap.pendingAccountGate).toBeUndefined(); // logging in answers the gate
    expect(snap.welcomeSeen).toBe(true);
    expect(snap.merged).toBeUndefined(); // the phone had no workouts: nothing was joined
    expect(
      world.server
        .rowsOf(world.session.user.id)
        .some((r) => JSON.stringify(r).includes('welcomeSeen')),
    ).toBe(false);

    await reopened.engine.logout();
    expect(reopened.engine.getSnapshot().welcomeSeen).toBeUndefined();
  });
});

describe('the first login resumes after the app closes', () => {
  it('keeps «N de M entrenos» and the merge notice across a reopening mid-upload', async () => {
    const { clock, server } = world;
    const live = () =>
      server
        .rowsOf(world.session.user.id)
        .filter((r) => r.entity === 'workout' && r.payload !== null).length;
    const accountBefore = live();
    const c = await phone(server, clock, { batchSize: 3 });
    for (const i of [600, 601]) {
      await logWorkout(c, i, {
        exercises: [{ exerciseId: SQUAT, sets: [{ weightKg: 70, reps: 5 }] }],
      });
    }
    const pushes = () => server.requests.filter((r) => r.path === '/sync/push').length;
    const before = pushes();
    server.cut = (request) =>
      request.path === '/sync/push' && pushes() - before >= 2 ? 'cut-before' : undefined;
    await c.engine.login(server.createSession('a@x.com'));
    server.cut = () => undefined;

    const mid = await state(c);
    expect(mid).toMatchObject({
      firstUploadTotal: 2,
      loginPhoneWorkouts: 2,
      loginAccountWorkouts: accountBefore,
    });
    expect(await c.store.pendingCount()).toBeGreaterThan(0);

    // closed and reopened: a new engine over the same store
    const reopened = await phone(server, clock, {
      batchSize: 3,
      driver: c.driver,
      tokens: c.tokens,
    });
    await reopened.engine.start();
    const resumed = reopened.engine.getSnapshot().firstUpload!;
    expect(resumed.total).toBe(2);
    expect(resumed.sent).toBeLessThan(2);
    expect(reopened.engine.getSnapshot().merged).toBeUndefined();
    await reopened.engine.syncNow();
    reopened.engine.stop();

    expect(reopened.engine.getSnapshot().firstUpload).toBeUndefined();
    expect(reopened.engine.getSnapshot().merged).toEqual({
      phoneWorkouts: 2,
      accountWorkouts: accountBefore,
    });
    const end = await state(reopened);
    expect(end.firstUploadTotal).toBeUndefined();
    expect(end.loginPhoneWorkouts).toBeUndefined();
    expect(end.loginAccountWorkouts).toBeUndefined();
    expect(live()).toBe(accountBefore + 2);
  });
});
