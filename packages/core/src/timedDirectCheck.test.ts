/** A timed set completed with the direct ✓ (planned time) goes through the sync outbox like a stopwatch one. */
import { createDomainServices } from './services';
import { createSqliteRepositories, createSyncStore } from './sqlite';
import { createSqlJsDriver } from './testing/sqlJsDriver';

const NOW = new Date('2026-12-15T12:00:00.000Z');

it('stores the planned duration and queues the set (and its uncheck) in the outbox', async () => {
  const driver = await createSqlJsDriver();
  const repos = await createSqliteRepositories(driver, { now: () => NOW });
  const store = createSyncStore(driver, () => NOW);
  const services = createDomainServices(repos, { now: () => NOW });
  const plank = (await repos.exercises.list()).find((e) => e.name === 'Plancha')!;
  const free = await services.startFreeWorkout();
  const added = await services.addExercisesToWorkout(free.id, [plank.id]);
  const set = added.exercises[0]!.sets[0]!;
  // Whatever is pending before the check (the workout itself) is sent first.
  const before = await store.pendingCount();

  await services.completeSet(set.id, { durationSeconds: 30 });
  const stored = (await repos.workouts.getById(free.id))!.exercises[0]!.sets[0]!;
  expect(stored).toMatchObject({ completed: true, durationSeconds: 30 });
  const pending = await store.readPending(100, NOW.getTime());
  const row = pending.find((c) => c.entity === 'workoutSet' && c.id === set.id);
  expect(row?.payload).toMatchObject({ completed: true, durationSeconds: 30 });
  expect(await store.pendingCount()).toBeGreaterThanOrEqual(before);

  // Unchecking is queued too: it returns to pending on the server.
  await store.markSent(pending);
  await services.uncompleteSet(set.id);
  const again = await store.readPending(100, NOW.getTime());
  expect(again.find((c) => c.id === set.id)?.payload).toMatchObject({ completed: false });
});
