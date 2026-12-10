import type { ID } from '../contracts';
import { createDomainServices } from '../services';
import { FakeSyncServer } from '../testing/fakeSyncServer';
import { ManualClock, phone, settle, type Client } from '../testing/syncHarness';
import { CHALK, SQUAT } from '../testing/historyBuilder';

/**
 * Moving data between servers (test -> production): phone A exports, a fresh phone B imports
 * (before or after creating the account on the new server) and everything ends up on the server.
 */

const DAY_NOTE = 'Hoy me dolía el hombro';
const FIXED_NOTE = 'Pausa de 1 segundo abajo';
const WORKOUT_NOTE = 'Buen día';

interface Source {
  ids: ID[];
  workoutId: ID;
}

const services = (c: Client, clock: ManualClock) =>
  createDomainServices(c.repos, { now: () => new Date(clock.nowMs()) });

/** Routines, a finished workout with sets, notes and accessories, all offline (no account). */
async function fill(a: Client, clock: ManualClock): Promise<Source> {
  const svc = services(a, clock);
  const routine = await a.repos.routines.create({ name: 'Fuerza' });
  const day = await a.repos.routines.addDay(routine.id, { name: 'Día A' });
  const other = await a.repos.routines.create({ name: 'Otra rutina' });
  await a.repos.routines.addPlannedExercises(day.id, [
    { exerciseId: SQUAT, plannedSets: [{ reps: '5' }, { reps: '5' }] },
  ]);
  await a.repos.exercises.setNotes(SQUAT, FIXED_NOTE);
  const custom = await a.repos.accessories.create({ name: 'Mi banco' });

  const started = await svc.startWorkoutFromDay(day.id);
  await a.repos.workouts.update(started.id, { accessoriesTracked: true, notes: WORKOUT_NOTE });
  const detail = (await a.repos.workouts.getById(started.id))!;
  const we = detail.exercises[0]!;
  await a.repos.workouts.updateWorkoutExercise(we.id, { note: DAY_NOTE });
  for (const [i, set] of we.sets.entries()) {
    await a.repos.workouts.setSetAccessories(set.id, [CHALK, custom.id]);
    await svc.completeSet(set.id, { weightKg: 100 + i * 5, reps: 5 });
  }
  await svc.finishWorkout(started.id);

  const done = (await a.repos.workouts.getById(started.id))!;
  const snapshot = await a.repos.backup.snapshot();
  const ids = [
    routine.id,
    other.id,
    day.id,
    custom.id,
    done.id,
    ...done.exercises.flatMap((e) => [e.id, ...e.sets.map((s) => s.id)]),
    ...snapshot.workoutSetAccessories.map((r) => `${r.workoutSetId}:${r.accessoryId}`),
  ];
  return { ids, workoutId: done.id };
}

const rowIds = (server: FakeSyncServer, userId: string) =>
  new Set(
    server
      .rowsOf(userId)
      .filter((r) => r.payload !== null)
      .map((r) => r.id),
  );

const payloadsText = (server: FakeSyncServer, userId: string) =>
  JSON.stringify(server.rowsOf(userId).map((r) => r.payload));

async function exported() {
  const clock = new ManualClock();
  const test = new FakeSyncServer(clock);
  const a = await phone(test, clock);
  const source = await fill(a, clock);
  const payload = await services(a, clock).exportAllData();
  return { clock, source, payload };
}

function expectEverythingOnServer(server: FakeSyncServer, userId: string, source: Source) {
  const onServer = rowIds(server, userId);
  expect(source.ids.length).toBeGreaterThan(8);
  for (const id of source.ids) expect(onServer.has(id)).toBe(true);
  const text = payloadsText(server, userId);
  for (const note of [DAY_NOTE, FIXED_NOTE, WORKOUT_NOTE]) expect(text).toContain(note);
}

describe('moving data test -> production', () => {
  it('import before creating the account, then login: the server gets everything', async () => {
    const { clock, source, payload } = await exported();
    const production = new FakeSyncServer(clock);
    const b = await phone(production, clock);
    await services(b, clock).importAllData(payload);
    expect(await b.store.pendingCount()).toBeGreaterThan(0);

    const session = production.createSession('moved@x.com');
    await b.engine.login(session);
    await settle();
    await b.engine.syncNow();

    expectEverythingOnServer(production, session.user.id, source);
    expect(await b.store.pendingCount()).toBe(0);
    expect(b.engine.getSnapshot()).toMatchObject({ pending: 0, hasAccount: true });
    expect((await b.repos.workouts.getById(source.workoutId))?.finishedAt).toBeDefined();
  });

  it('import after login on an empty account: the server gets everything', async () => {
    const { clock, source, payload } = await exported();
    const production = new FakeSyncServer(clock);
    const b = await phone(production, clock);
    const session = production.createSession('moved@x.com');
    await b.engine.login(session);
    await settle();
    expect(await b.store.pendingCount()).toBe(0);

    await services(b, clock).importAllData(payload);
    await b.engine.syncNow();
    await settle();
    await b.engine.syncNow();

    expectEverythingOnServer(production, session.user.id, source);
    expect(await b.store.pendingCount()).toBe(0);
    expect(b.engine.getSnapshot()).toMatchObject({ pending: 0, hasAccount: true });
  });
});
