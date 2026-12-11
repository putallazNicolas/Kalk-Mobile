import { FREE_WORKOUTS_WITHOUT_ACCOUNT } from '../contracts';
import { FakeSyncServer, type FakeRequest } from '../testing/fakeSyncServer';
import { ManualClock, phone, realDelay, settle, type Client } from '../testing/syncHarness';

/** Routines (name, with their weeks) as the app reads them, for comparing two phones. */
const routineNames = async (c: Client) =>
  (await c.repos.routines.list({ includeArchived: true })).map((r) => r.name).sort();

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

const setup = () => {
  const clock = new ManualClock();
  return { clock, server: new FakeSyncServer(clock) };
};

describe('first login', () => {
  it('uploads everything to the account and ends todoSubido with lastBackupAt', async () => {
    const { clock, server } = setup();
    const a = await phone(server, clock);
    const routine = await a.repos.routines.create({ name: 'Push' });
    await a.repos.routines.addDay(routine.id, { name: 'D1' });
    await a.repos.settings.update({ unit: 'lb' });
    await a.engine.refresh();
    expect(a.engine.getSnapshot()).toMatchObject({ hasAccount: false, status: 'pendiente' });

    const session = server.createSession('a@x.com');
    await a.engine.login(session);

    const snap = a.engine.getSnapshot();
    expect(snap).toMatchObject({ status: 'todoSubido', pending: 0, hasAccount: true });
    expect(snap.lastBackupAt).toBeDefined();
    expect(snap.firstUpload).toBeUndefined();
    const rows = server.rowsOf(session.user.id);
    expect(rows.map((r) => r.entity)).toEqual(
      expect.arrayContaining(['routine', 'routineWeek', 'routineDay', 'setting']),
    );
    // the local rows now belong to the account (and so does what the server holds)
    expect((await a.repos.routines.getById(routine.id))?.ownerId).toBe(session.user.id);
    expect(rows.find((r) => r.id === routine.id)?.payload).toMatchObject({
      ownerId: session.user.id,
    });
    expect(a.tokens.session).toEqual(session);
  });

  it('pulls what the account already has (another phone) and merges without duplicates', async () => {
    const { clock, server } = setup();
    const a = await phone(server, clock);
    await a.repos.routines.create({ name: 'De A' });
    const session = server.createSession('a@x.com');
    await a.engine.login(session);

    const b = await phone(server, clock);
    await b.repos.routines.create({ name: 'De B' });
    await b.engine.login(server.createSession('a@x.com'));
    await a.engine.syncNow();

    expect(await routineNames(a)).toEqual(['De A', 'De B']);
    expect(await routineNames(b)).toEqual(['De A', 'De B']);
    // the catalog uses the same ids on both phones: no duplicates on the server
    const ids = server.rowsOf(session.user.id).map((r) => `${r.entity}|${r.id}`);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('uploads in batches and shows progress', async () => {
    const { clock, server } = setup();
    const a = await phone(server, clock, { batchSize: 5 });
    for (let i = 0; i < 3; i++) await finishedWorkout(a, i); // 3 workouts, 4 rows each
    for (let i = 0; i < 6; i++) await a.repos.routines.create({ name: `R${i}` });
    const total = await a.store.pendingCount(); // 12 + 6 routines + 6 weeks
    const seen: number[] = [];
    a.engine.subscribe((s) => {
      if (s.firstUpload) seen.push(s.firstUpload.sent);
    });
    await a.engine.login(server.createSession('a@x.com'));
    const pushes = server.requests.filter((r) => r.path === '/sync/push');
    expect(pushes).toHaveLength(Math.ceil(total / 5));
    expect(seen).toContain(3); // «N de M entrenos»: 3 workouts, counted when none of its rows is pending
    expect(seen).toEqual([...seen].sort((x, y) => x - y));
    expect(a.engine.getSnapshot().firstUpload).toBeUndefined();
    expect(server.rowsOf('user-1').length).toBe(total);
  });

  it('resumes after the app is closed mid-way, with no duplicates', async () => {
    const { clock, server } = setup();
    const a = await phone(server, clock, { batchSize: 4 });
    for (let i = 0; i < 3; i++) await finishedWorkout(a, i);
    for (let i = 0; i < 6; i++) await a.repos.routines.create({ name: `R${i}` });
    const total = await a.store.pendingCount();
    // the network dies for good after the second push
    server.cut = (r) => (r.path === '/sync/push' && r.n >= 3 ? 'cut-before' : undefined);
    await a.engine.login(server.createSession('a@x.com'));
    const uploaded = server.rowsOf('user-1').length;
    expect(uploaded).toBeGreaterThan(0);
    expect(uploaded).toBeLessThan(total);
    expect(await a.store.pendingCount()).toBe(total - uploaded);

    // the app is killed and reopened: same database, same tokens, a new engine
    const reopened = await phone(server, clock, {
      driver: a.driver,
      tokens: a.tokens,
      batchSize: 4,
    });
    server.cut = () => undefined;
    const unsent = (await a.store.workoutUploadCounts()).pending;
    expect(unsent).toBeGreaterThan(0);
    await reopened.engine.start();
    expect(reopened.engine.getSnapshot().firstUpload).toEqual({ sent: 3 - unsent, total: 3 });
    await reopened.engine.syncNow();
    expect(await reopened.store.pendingCount()).toBe(0);
    const ids = server.rowsOf('user-1').map((r) => `${r.entity}|${r.id}`);
    expect(ids).toHaveLength(total);
    expect(new Set(ids).size).toBe(total);
    expect(reopened.engine.getSnapshot().status).toBe('todoSubido');
    reopened.engine.stop();
  });
});

describe('two phones', () => {
  it('edits made offline on both sides merge, and the later edit of one row wins', async () => {
    const { clock, server } = setup();
    const a = await phone(server, clock);
    const routine = await a.repos.routines.create({ name: 'Base' });
    await a.engine.login(server.createSession('a@x.com'));
    const b = await phone(server, clock);
    await b.engine.login(server.createSession('a@x.com'));
    expect(await routineNames(b)).toEqual(['Base']);

    a.network.set(false);
    b.network.set(false);
    await a.repos.routines.create({ name: 'Solo A' });
    await b.repos.routines.create({ name: 'Solo B' });
    await a.repos.routines.update(routine.id, { name: 'Editada en A' });
    await realDelay(5); // B's edit is later in real time
    await b.repos.routines.update(routine.id, { name: 'Editada en B' });
    await a.engine.refresh();
    expect(a.engine.getSnapshot().status).toBe('sinSeñal');

    b.network.set(true);
    a.network.set(true);
    await b.engine.syncNow();
    await a.engine.syncNow();
    await b.engine.syncNow();

    expect(await routineNames(a)).toEqual(['Editada en B', 'Solo A', 'Solo B']);
    expect(await routineNames(b)).toEqual(['Editada en B', 'Solo A', 'Solo B']);
    expect(a.engine.getSnapshot().status).toBe('todoSubido');
  });

  it('a deletion travels as a tombstone', async () => {
    const { clock, server } = setup();
    const a = await phone(server, clock);
    const routine = await a.repos.routines.create({ name: 'Borrar' });
    await a.repos.routines.addDay(routine.id, { name: 'D' });
    await a.engine.login(server.createSession('a@x.com'));
    const b = await phone(server, clock);
    await b.engine.login(server.createSession('a@x.com'));
    expect(await b.repos.routines.getById(routine.id)).not.toBeNull();

    await a.repos.routines.delete(routine.id);
    await a.engine.syncNow();
    await b.engine.syncNow();
    expect(await b.repos.routines.getById(routine.id)).toBeNull();
    expect(await b.store.pendingCount()).toBe(0); // no echo of the delete
  });
});

describe('connectivity', () => {
  it('does not call the server offline, and syncs when the signal returns', async () => {
    const { clock, server } = setup();
    const a = await phone(server, clock);
    await a.engine.login(server.createSession('a@x.com'));
    await a.engine.start();
    const before = server.requests.length;
    a.network.set(false);
    await a.repos.routines.create({ name: 'Sin señal' });
    await a.engine.syncNow();
    expect(server.requests.length).toBe(before);
    expect(a.engine.getSnapshot()).toMatchObject({ status: 'sinSeñal', pending: 2 });

    a.network.set(true); // the subscription starts a run
    await settle();
    expect(a.engine.getSnapshot()).toMatchObject({ status: 'todoSubido', pending: 0 });
    expect(server.rowsOf('user-1').some((r) => r.entity === 'routine')).toBe(true);
    a.engine.stop();
  });

  it('retries with backoff after a network cut mid-push (response lost) without duplicating', async () => {
    const { clock, server } = setup();
    const a = await phone(server, clock, { backoffMs: [1000, 2000] });
    await a.engine.login(server.createSession('a@x.com'));
    await a.engine.start();
    await a.repos.routines.create({ name: 'R' });
    // the server stores the batch, but the phone never hears back
    let cuts = 0;
    server.cut = (r: FakeRequest) =>
      r.path === '/sync/push' && cuts++ < 2 ? 'cut-after' : undefined;
    a.engine.onForeground();
    await settle();
    expect(a.engine.getSnapshot()).toMatchObject({ status: 'sinSeñal', pending: 2 });
    expect(a.engine.getSnapshot().lastError).toBeDefined();
    await clock.advance(999);
    expect(a.engine.getSnapshot().pending).toBe(2);
    await clock.advance(1); // first retry (cut again), the next waits 2 s
    await clock.advance(2000);
    expect(a.engine.getSnapshot()).toMatchObject({ status: 'todoSubido', pending: 0 });
    expect(a.engine.getSnapshot().lastError).toBeUndefined();
    const rows = server.rowsOf('user-1').filter((r) => r.entity === 'routine');
    expect(rows).toHaveLength(1);
    a.engine.stop();
  });

  it('moves to error after repeated failures and recovers on its own', async () => {
    const { clock, server } = setup();
    const a = await phone(server, clock, { backoffMs: [1000], errorAfterFailures: 2 });
    await a.engine.login(server.createSession('a@x.com'));
    await a.engine.start();
    server.cut = () => 'cut-before';
    await a.repos.routines.create({ name: 'R' });
    a.engine.onForeground();
    await settle();
    await clock.advance(1000);
    expect(a.engine.getSnapshot().status).toBe('error');
    server.cut = () => undefined;
    await clock.advance(1000);
    expect(a.engine.getSnapshot().status).toBe('todoSubido');
    a.engine.stop();
  });
});

describe('triggers', () => {
  it('single-flight: concurrent requests share one run (and one more pass for late changes)', async () => {
    const { clock, server } = setup();
    const a = await phone(server, clock);
    await a.engine.login(server.createSession('a@x.com'));
    await a.repos.routines.create({ name: 'R' });
    const before = server.requests.filter((r) => r.path === '/sync/push').length;
    await Promise.all([a.engine.syncNow(), a.engine.syncNow(), a.engine.syncNow()]);
    const pushes = server.requests.filter((r) => r.path === '/sync/push').length - before;
    expect(pushes).toBeLessThanOrEqual(2); // never three parallel runs
    expect(a.engine.getSnapshot().pending).toBe(0);
  });

  it('never blocks a local write while the server is slow', async () => {
    const { clock, server } = setup();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let hold = false;
    const a = await phone(server, clock, {
      transport: {
        baseUrl: 'https://api.test',
        fetch: async (url, init) => {
          if (hold) await gate;
          return server.fetch(url, init);
        },
      },
    });
    await a.engine.login(server.createSession('a@x.com'));
    await a.repos.routines.create({ name: 'Antes' });
    hold = true;
    a.engine.onForeground(); // starts a run in the background, stuck on the server
    const written = await a.repos.routines.create({ name: 'Mientras tanto' });
    expect(written.name).toBe('Mientras tanto'); // resolved without waiting for the run
    release();
    await a.engine.syncNow();
    expect(a.engine.getSnapshot().pending).toBe(0);
    expect(
      server.rowsOf('user-1').filter((r) => r.entity === 'routine' && r.id === written.id),
    ).toHaveLength(1);
  });

  it('the 60 s tick syncs only while there is something pending', async () => {
    const { clock, server } = setup();
    const a = await phone(server, clock);
    await a.engine.login(server.createSession('a@x.com'));
    await a.engine.start();
    await settle();
    const count = () => server.requests.length;
    const idle = count();
    await clock.advance(60_000);
    expect(count()).toBe(idle); // nothing pending: no request
    await a.repos.routines.create({ name: 'R' });
    await clock.advance(60_000);
    await settle();
    expect(count()).toBeGreaterThan(idle);
    expect(a.engine.getSnapshot().pending).toBe(0);
    a.engine.stop();
  });
});

describe('tokens', () => {
  it('refreshes once on a 401 and carries on; the rotated token is stored', async () => {
    const { clock, server } = setup();
    const a = await phone(server, clock);
    const session = server.createSession('a@x.com');
    await a.engine.login(session);
    server.expireAccessTokens();
    await a.repos.routines.create({ name: 'R' });
    await a.engine.syncNow();
    expect(a.engine.getSnapshot()).toMatchObject({ status: 'todoSubido', pending: 0 });
    expect(a.tokens.session?.refreshToken).not.toBe(session.refreshToken);
    expect(server.requests.filter((r) => r.path === '/auth/refresh')).toHaveLength(1);
  });

  it('refreshes ahead of time when the access token is about to expire', async () => {
    const { clock, server } = setup();
    const a = await phone(server, clock);
    await a.engine.login(server.createSession('a@x.com'));
    await clock.advance(61 * 60 * 1000);
    await a.repos.routines.create({ name: 'R' });
    await a.engine.syncNow();
    expect(server.requests.filter((r) => r.path === '/auth/refresh')).toHaveLength(1);
    expect(a.engine.getSnapshot().status).toBe('todoSubido');
  });

  it('a refused refresh ends in error and leaves the data and the outbox untouched', async () => {
    const { clock, server } = setup();
    const a = await phone(server, clock);
    await a.engine.login(server.createSession('a@x.com'));
    server.expireAccessTokens();
    server.revokeRefreshTokens();
    await a.repos.routines.create({ name: 'Local' });
    await a.engine.syncNow();
    expect(a.engine.getSnapshot()).toMatchObject({
      status: 'error',
      lastError: 'auth',
      pending: 2,
      hasAccount: true,
    });
    expect(await routineNames(a)).toEqual(['Local']);
    // logging in again clears the error and uploads
    await a.engine.login(server.createSession('a@x.com'));
    expect(a.engine.getSnapshot()).toMatchObject({ status: 'todoSubido', pending: 0 });
  });
});

describe('no-account margin', () => {
  it('counts finished workouts and asks for registration only with signal', async () => {
    const { clock, server } = setup();
    const a = await phone(server, clock);
    await a.engine.refresh();
    for (let i = 0; i < FREE_WORKOUTS_WITHOUT_ACCOUNT - 1; i++) a.engine.onWorkoutStarted();
    await settle();
    expect(a.engine.getSnapshot().registroRequerido).toBe(false);
    a.network.set(false);
    a.engine.onWorkoutStarted();
    await settle();
    expect((await a.store.getState()).workoutsWithoutAccount).toBe(FREE_WORKOUTS_WITHOUT_ACCOUNT);
    expect(a.engine.getSnapshot().registroRequerido).toBe(false); // offline: never
    await a.engine.start(); // reads the network again
    a.network.set(true);
    await settle();
    expect(a.engine.getSnapshot().registroRequerido).toBe(true);
    // without an account only the server check goes out, never data
    expect(server.requests.every((r) => r.path === '/health')).toBe(true);
    await a.engine.login(server.createSession('a@x.com'));
    expect(a.engine.getSnapshot().registroRequerido).toBe(false);
    a.engine.stop();
  });

  it('with signal but no server it never asks: no server is the same as no signal', async () => {
    const { clock, server } = setup();
    const a = await phone(server, clock);
    server.cut = (r) => (r.path === '/health' ? 'cut-before' : undefined);
    await a.engine.start();
    for (let i = 0; i < FREE_WORKOUTS_WITHOUT_ACCOUNT; i++) a.engine.onWorkoutStarted();
    await settle();
    expect(await a.engine.checkServer()).toBe(false);
    expect(a.engine.getSnapshot()).toMatchObject({
      registroRequerido: false,
      guestWorkoutsUsed: 3,
    });
    // the server comes back: it asks
    server.cut = () => undefined;
    expect(await a.engine.checkServer()).toBe(true);
    expect(a.engine.getSnapshot().registroRequerido).toBe(true);
    // offline: never, even with a server
    a.network.set(false);
    await settle();
    expect(a.engine.getSnapshot().registroRequerido).toBe(false);
    expect(await a.engine.checkServer()).toBe(false);
    a.engine.stop();
  });

  it('a server that does not answer in time counts as no server', async () => {
    const { clock } = setup();
    const a = await phone({ fetch: () => new Promise(() => undefined) }, clock);
    for (let i = 0; i < FREE_WORKOUTS_WITHOUT_ACCOUNT; i++) a.engine.onWorkoutStarted();
    await settle();
    const answer = a.engine.checkServer(3000);
    await settle();
    await clock.advance(3000);
    expect(await answer).toBe(false);
    expect(a.engine.getSnapshot()).toMatchObject({
      registroRequerido: false,
      guestWorkoutsUsed: 3,
    });
  });

  it('does not count workouts once there is an account, and syncs instead', async () => {
    const { clock, server } = setup();
    const a = await phone(server, clock);
    await a.engine.login(server.createSession('a@x.com'));
    await a.repos.routines.create({ name: 'R' });
    a.engine.onWorkoutStarted();
    await settle();
    expect((await a.store.getState()).workoutsWithoutAccount).toBe(0);
    expect(a.engine.getSnapshot().pending).toBe(0);
  });
});

describe('logout', () => {
  it('warns when changes are pending, and does nothing unless forced', async () => {
    const { clock, server } = setup();
    const a = await phone(server, clock);
    await a.engine.login(server.createSession('a@x.com'));
    a.network.set(false);
    await a.repos.routines.create({ name: 'Sin subir' });
    const warned = await a.engine.logout();
    expect(warned).toEqual({ loggedOut: false, pending: 2 });
    expect(a.tokens.session).not.toBeNull();
    expect(a.engine.getSnapshot().hasAccount).toBe(true);

    const forced = await a.engine.logout({ force: true });
    expect(forced).toEqual({ loggedOut: true, pending: 2 });
    expect(a.tokens.session).toBeNull();
    expect(a.engine.getSnapshot().hasAccount).toBe(false);
    expect(await routineNames(a)).toEqual([]); // the phone is a fresh install again
  });

  it('logs out cleanly with nothing pending and a later login starts from the new account', async () => {
    const { clock, server } = setup();
    const a = await phone(server, clock);
    await a.repos.routines.create({ name: 'R' });
    await a.engine.login(server.createSession('a@x.com'));
    expect(await a.engine.logout()).toEqual({ loggedOut: true, pending: 0 });
    expect((await a.store.getState()).since).toBe(0);
    await a.engine.login(server.createSession('b@x.com'));
    expect(a.engine.getSnapshot().status).toBe('todoSubido');
  });
});

describe('read-only rows written by a coach (V3)', () => {
  const COACH = 'coach-1';
  const STAMP = '2026-12-01T10:00:00.000Z#0000@coach:coach-1';
  const routinePayload = (userId: string) => ({
    id: 'asg-1',
    name: 'Del profe',
    isActive: false,
    archived: false,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    ownerId: userId,
    createdBy: COACH,
    authorId: COACH,
    authorName: 'Lucía',
  });

  const withAssignedProgram = async () => {
    const { clock, server } = setup();
    const a = await phone(server, clock);
    const session = server.createSession('a@x.com');
    await a.engine.login(session);
    server.injectRow(session.user.id, {
      entity: 'routine',
      id: 'asg-1',
      updatedAt: STAMP,
      deletedAt: null,
      payload: routinePayload(session.user.id),
    });
    await a.engine.syncNow();
    return { clock, server, a, session };
  };

  it('pulls an assigned program locked, and activating it syncs without touching the rest', async () => {
    const { server, a, session } = await withAssignedProgram();
    expect((await a.repos.routines.getById('asg-1'))?.readOnly).toBe(true);
    await a.repos.routines.setActive('asg-1');
    await a.engine.syncNow();
    expect(a.engine.getSnapshot()).toMatchObject({ status: 'todoSubido', pending: 0 });
    const row = server.rowsOf(session.user.id).find((r) => r.id === 'asg-1');
    expect(row?.payload).toMatchObject({ isActive: true, name: 'Del profe', authorId: COACH });
    expect((await a.repos.routines.getById('asg-1'))?.isActive).toBe(true);
  });

  it('applies `current` on a read_only rejection and drops the pending change', async () => {
    const { server, a, session } = await withAssignedProgram();
    // an edit that skipped the repository lock (an older app version, say)
    await a.driver.run(`UPDATE routines SET "name" = 'Cambiado a mano' WHERE "id" = 'asg-1'`);
    expect(await a.store.pendingCount()).toBe(1);
    const pushes = () => server.requests.filter((r) => r.path === '/sync/push').length;

    await a.engine.syncNow();

    expect((await a.repos.routines.getById('asg-1'))?.name).toBe('Del profe');
    expect(await a.store.pendingCount()).toBe(0);
    expect(a.engine.getSnapshot()).toMatchObject({ status: 'todoSubido', pending: 0 });
    const row = server.rowsOf(session.user.id).find((r) => r.id === 'asg-1');
    expect(row?.payload).toMatchObject({ name: 'Del profe' });
    // nothing is resent
    const sent = pushes();
    await a.engine.syncNow();
    expect(pushes()).toBe(sent);
  });

  it('restores a deleted coach row the same way', async () => {
    const { a } = await withAssignedProgram();
    await a.driver.run(`DELETE FROM routines WHERE "id" = 'asg-1'`);
    await a.engine.syncNow();
    expect((await a.repos.routines.getById('asg-1'))?.name).toBe('Del profe');
    expect(await a.store.pendingCount()).toBe(0);
  });
});
