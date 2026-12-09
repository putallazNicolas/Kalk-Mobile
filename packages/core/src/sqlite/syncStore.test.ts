import type { Repositories, SyncChange } from '../contracts';
import { formatHlc } from '../sync/hlc';
import { createSqlJsDriver } from '../testing/sqlJsDriver';
import { createSqliteRepositories, createSyncStore, type SyncStore } from './index';

type Driver = Awaited<ReturnType<typeof createSqlJsDriver>>;

async function setup(): Promise<{ driver: Driver; repos: Repositories; store: SyncStore }> {
  const driver = await createSqlJsDriver();
  const repos = await createSqliteRepositories(driver, { seed: false });
  await driver.run('DELETE FROM sync_outbox');
  return { driver, repos, store: createSyncStore(driver) };
}

const outboxIds = async (driver: Driver) =>
  (await driver.all<{ entity: string; id: string }>('SELECT * FROM sync_outbox')).map(
    (r) => `${r.entity}:${r.id}`,
  );

const FAR = Date.UTC(2090, 0, 1);
const stamp = (ms: number, device = 'other', counter = 0) => formatHlc(ms, counter, device);
const change = (
  entity: SyncChange['entity'],
  id: string,
  updatedAt: string,
  payload: Record<string, unknown> | null,
  deletedAt: string | null = null,
): SyncChange => ({ entity, id, updatedAt, deletedAt, payload });

const routinePayload = (id: string, name: string) => ({
  id,
  name,
  isActive: false,
  archived: false,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  ownerId: 'acc-1',
  createdBy: 'acc-1',
  authorId: 'acc-1',
});

describe('sync store: state', () => {
  it('reads and patches sync_state, never the device id', async () => {
    const { store } = await setup();
    const first = await store.getState();
    expect(first).toMatchObject({ accountId: '', since: 0, workoutsWithoutAccount: 0 });
    expect(first.lastBackupAt).toBeUndefined();
    const next = await store.updateState({
      since: 412,
      lastBackupAt: '2026-12-06T10:00:00.000Z',
      workoutsWithoutAccount: 2,
    });
    expect(next).toMatchObject({
      deviceId: first.deviceId,
      since: 412,
      lastBackupAt: '2026-12-06T10:00:00.000Z',
      workoutsWithoutAccount: 2,
    });
    expect((await store.updateState({ lastBackupAt: undefined })).lastBackupAt).toBeUndefined();
  });
});

describe('sync store: reading pending changes', () => {
  it('returns the row as payload with a stable HLC stamp of this device', async () => {
    const { repos, store } = await setup();
    const routine = await repos.routines.create({ name: 'Push' });
    expect(await store.pendingCount()).toBe(2); // routine + its week
    const changes = await store.readPending(10);
    const { deviceId, lastHlc } = await store.getState();
    const routineChange = changes.find((c) => c.entity === 'routine');
    expect(routineChange).toMatchObject({
      id: routine.id,
      deletedAt: null,
      payload: { id: routine.id, name: 'Push', isActive: false, authorId: 'local-user' },
    });
    expect(routineChange?.updatedAt).toMatch(/^\d{4}-.*Z#\d{4}@/);
    expect(routineChange?.updatedAt.endsWith(`@${deviceId}`)).toBe(true);
    expect(changes.map((c) => c.updatedAt)).toEqual([...changes.map((c) => c.updatedAt)].sort());
    expect(new Set(changes.map((c) => c.updatedAt)).size).toBe(changes.length);
    expect(lastHlc).toBe(changes[changes.length - 1]?.updatedAt);
    expect(await store.readPending(10)).toEqual(changes); // same stamps when read again
    expect(await store.readPending(1)).toHaveLength(1);
  });

  it('is pulled forward by the server time', async () => {
    const { repos, store } = await setup();
    await repos.routines.create({ name: 'A' });
    const [first] = await store.readPending(1, FAR);
    expect(first?.updatedAt.startsWith('2090-01-01T00:00:00.000Z#')).toBe(true);
  });

  it('sends a physical delete as a tombstone and a soft delete with its payload', async () => {
    const { driver, repos, store } = await setup();
    const routine = await repos.routines.create({ name: 'R' });
    const day = await repos.routines.addDay(routine.id, { name: 'D' });
    await store.markSent(await store.readPending(50));
    await repos.routines.deleteDay(day.id);
    const [tombstone] = (await store.readPending(50)).filter((c) => c.entity === 'routineDay');
    expect(tombstone).toMatchObject({ id: day.id, payload: null });
    expect(tombstone?.deletedAt).toMatch(/^\d{4}-.*Z$/);

    const workout = await repos.workouts.create({ kind: 'free', name: 'Libre', exercises: [] });
    await repos.workouts.discard(workout.id);
    const sent = (await store.readPending(50)).find((c) => c.entity === 'workout');
    expect(sent).toBeDefined(); // hard or soft, it is queued
    expect(await outboxIds(driver)).toContain(`workout:${workout.id}`);
  });

  it('turns composite-key rows into derived ids', async () => {
    const { driver, store } = await setup();
    await driver.run(
      `INSERT INTO exercises ("id","name","muscleGroup","isCustom","createdAt","updatedAt","ownerId","createdBy")
       VALUES ('e1','E','chest',1,'t','t','local-user','local-user')`,
    );
    await driver.run(
      `INSERT INTO accessory ("id","name","isCustom","isVisible","order","defaultPatterns","createdAt","updatedAt","ownerId","createdBy")
       VALUES ('a1','A',1,1,0,'[]','t','t','local-user','local-user')`,
    );
    await driver.run(
      `INSERT INTO exercise_accessory ("exerciseId","accessoryId","order","updatedAt") VALUES ('e1','a1',0,'t')`,
    );
    const link = (await store.readPending(50)).find((c) => c.entity === 'exerciseAccessory');
    expect(link).toMatchObject({
      id: 'e1:a1',
      payload: { exerciseId: 'e1', accessoryId: 'a1', order: 0 },
    });
  });

  it('sends settings as key/value and the account id in place of local-user once logged in', async () => {
    const { repos, store } = await setup();
    await repos.settings.update({ unit: 'lb' });
    await store.assignAccount('acc-1');
    const routine = await repos.routines.create({ name: 'After login' });
    const changes = await store.readPending(50);
    expect(changes.find((c) => c.entity === 'setting')?.payload).toEqual({
      key: 'unit',
      value: 'lb',
    });
    expect(changes.find((c) => c.id === routine.id)?.payload).toMatchObject({
      ownerId: 'acc-1',
      createdBy: 'acc-1',
      authorId: 'acc-1',
    });
  });
});

describe('sync store: marking sent', () => {
  it('removes sent rows but keeps a row edited after it was read', async () => {
    const { repos, store } = await setup();
    const routine = await repos.routines.create({ name: 'A' });
    const changes = await store.readPending(50);
    await repos.routines.update(routine.id, { name: 'B' }); // edited while the push was in flight
    await store.markSent(changes);
    expect(await store.pendingCount()).toBe(1);
    const [again] = await store.readPending(50);
    expect(again?.payload).toMatchObject({ name: 'B' });
    expect(
      (again?.updatedAt ?? '') > (changes.find((c) => c.id === routine.id)?.updatedAt ?? ''),
    ).toBe(true);
    await store.markSent([again as SyncChange]);
    expect(await store.pendingCount()).toBe(0);
  });
});

describe('sync store: applying remote changes', () => {
  it('writes new rows without echo and the repositories read them', async () => {
    const { driver, repos, store } = await setup();
    const result = await store.applyRemote([
      change('routine', 'r-remote', stamp(FAR), routinePayload('r-remote', 'De otro teléfono')),
      change('routineWeek', 'w-remote', stamp(FAR), {
        id: 'w-remote',
        routineId: 'r-remote',
        order: 0,
      }),
      change('routineDay', 'd-remote', stamp(FAR), {
        id: 'd-remote',
        routineId: 'r-remote',
        weekId: 'w-remote',
        name: 'Día',
        order: 0,
      }),
    ]);
    expect(result).toEqual({ applied: 3, skipped: 0, invalid: 0, touchedOnlyInAccount: [] });
    expect(await store.pendingCount()).toBe(0);
    const routine = await repos.routines.getById('r-remote');
    expect(routine?.name).toBe('De otro teléfono');
    expect(routine?.days[0]).toMatchObject({ id: 'd-remote', weekId: 'w-remote' });
    // triggers are back on afterwards
    await repos.routines.update('r-remote', { name: 'Local' });
    expect(await outboxIds(driver)).toEqual(['routine:r-remote']);
  });

  it('accepts children before their parents (foreign keys are checked at the end)', async () => {
    const { repos, store } = await setup();
    const result = await store.applyRemote([
      change('routineDay', 'd1', stamp(FAR), {
        id: 'd1',
        routineId: 'r1',
        name: 'Día',
        order: 0,
      }),
      change('routine', 'r1', stamp(FAR), routinePayload('r1', 'R')),
    ]);
    expect(result.applied).toBe(2);
    expect((await repos.routines.getById('r1'))?.days).toHaveLength(1);
  });

  it('last write wins by HLC string, per row', async () => {
    const { repos, store } = await setup();
    const t = Date.UTC(2090, 0, 1);
    await store.applyRemote([change('routine', 'r1', stamp(t, 'B'), routinePayload('r1', 'v1'))]);
    // older, equal and newer
    const older = await store.applyRemote([
      change('routine', 'r1', stamp(t - 1), routinePayload('r1', 'older')),
    ]);
    const equal = await store.applyRemote([
      change('routine', 'r1', stamp(t, 'B'), routinePayload('r1', 'equal')),
    ]);
    expect([older.skipped, equal.skipped]).toEqual([1, 1]);
    expect((await repos.routines.getById('r1'))?.name).toBe('v1');
    // same millisecond: the counter, then the device id decide
    await store.applyRemote([
      change('routine', 'r1', stamp(t, 'B', 1), routinePayload('r1', 'counter')),
    ]);
    expect((await repos.routines.getById('r1'))?.name).toBe('counter');
    await store.applyRemote([
      change('routine', 'r1', stamp(t, 'A', 1), routinePayload('r1', 'lower device')),
    ]);
    expect((await repos.routines.getById('r1'))?.name).toBe('counter');
    await store.applyRemote([
      change('routine', 'r1', stamp(t, 'C', 1), routinePayload('r1', 'higher device')),
    ]);
    expect((await repos.routines.getById('r1'))?.name).toBe('higher device');
  });

  it('keeps a newer pending local edit and drops the pending row when the remote wins', async () => {
    const { repos, store } = await setup();
    const routine = await repos.routines.create({ name: 'Local' });
    await repos.routines.update(routine.id, { name: 'Local 2' });
    const old = await store.applyRemote([
      change(
        'routine',
        routine.id,
        stamp(Date.UTC(2020, 0, 1)),
        routinePayload(routine.id, 'viejo'),
      ),
    ]);
    expect(old.skipped).toBe(1);
    expect((await repos.routines.getById(routine.id))?.name).toBe('Local 2');
    expect(await store.pendingCount()).toBe(2);

    const newer = await store.applyRemote([
      change('routine', routine.id, stamp(FAR), routinePayload(routine.id, 'Remoto')),
    ]);
    expect(newer.applied).toBe(1);
    expect((await repos.routines.getById(routine.id))?.name).toBe('Remoto');
    expect(await store.pendingCount()).toBe(1); // only the week is still pending
  });

  it('a pushed row does not come back older: the stamp is remembered', async () => {
    const { repos, store } = await setup();
    const routine = await repos.routines.create({ name: 'A' });
    const sent = await store.readPending(50);
    await store.markSent(sent);
    const mine = sent.find((c) => c.id === routine.id) as SyncChange;
    const stale = await store.applyRemote([
      change('routine', routine.id, stamp(Date.UTC(2020, 0, 1)), routinePayload(routine.id, 'old')),
    ]);
    expect(stale.skipped).toBe(1);
    const echo = await store.applyRemote([{ ...mine }]);
    expect(echo.skipped).toBe(1); // the server returning my own change is a no-op
  });

  it('a tombstone deletes the row (the cascaded ones come as their own); a later edit brings it back', async () => {
    const { repos, store } = await setup();
    const routine = await repos.routines.create({ name: 'R' });
    const day = await repos.routines.addDay(routine.id, { name: 'D' });
    await store.markSent(await store.readPending(50));
    await store.applyRemote([
      change('routine', routine.id, stamp(FAR), null, '2090-01-01T00:00:00.000Z'),
      change('routineDay', day.id, stamp(FAR), null, '2090-01-01T00:00:00.000Z'),
    ]);
    expect(await repos.routines.getById(routine.id)).toBeNull();
    expect(await repos.routines.getDay(day.id)).toBeNull();
    expect(await store.pendingCount()).toBe(0);
    const back = await store.applyRemote([
      change('routine', routine.id, stamp(FAR + 1000), routinePayload(routine.id, 'Vuelve')),
    ]);
    expect(back.applied).toBe(1);
    expect((await repos.routines.getById(routine.id))?.name).toBe('Vuelve');
  });

  it('writes settings and composite-key rows, and counts malformed rows', async () => {
    const { repos, store } = await setup();
    const result = await store.applyRemote([
      change('setting', 'unit', stamp(FAR), { key: 'unit', value: 'lb' }),
      change('exercise', 'e1', stamp(FAR), {
        id: 'e1',
        name: 'E',
        muscleGroup: 'chest',
        isCustom: true,
        createdAt: 't',
        updatedAt: 't',
        trackingType: 'reps',
        movementPattern: 'isolation',
        ownerId: 'acc-1',
        createdBy: 'acc-1',
      }),
      change('accessory', 'a1', stamp(FAR), {
        id: 'a1',
        name: 'A',
        isCustom: true,
        isVisible: true,
        order: 0,
        defaultPatterns: ['pull'],
        createdAt: 't',
        updatedAt: 't',
        ownerId: 'acc-1',
        createdBy: 'acc-1',
      }),
      change('exerciseAccessory', 'e1:a1', stamp(FAR), {
        exerciseId: 'e1',
        accessoryId: 'a1',
        order: 0,
        updatedAt: 't',
      }),
      change('routine', 'bad', stamp(FAR), { id: 'bad' }), // NOT NULL columns missing
    ]);
    expect(result).toEqual({ applied: 4, skipped: 0, invalid: 1, touchedOnlyInAccount: [] });
    expect((await repos.settings.get()).unit).toBe('lb');
    expect((await repos.exercises.getById('e1'))?.name).toBe('E');
    expect(await repos.routines.getById('bad')).toBeNull();
    // updating the link again must not delete it first (UPSERT, not REPLACE)
    await store.applyRemote([
      change('exerciseAccessory', 'e1:a1', stamp(FAR + 1), {
        exerciseId: 'e1',
        accessoryId: 'a1',
        order: 3,
        updatedAt: 't2',
      }),
    ]);
    expect(await store.pendingCount()).toBe(0);
  });

  it('updating a parent in place does not cascade-delete its children', async () => {
    const { repos, store } = await setup();
    const routine = await repos.routines.create({ name: 'R' });
    await repos.routines.addDay(routine.id, { name: 'D' });
    await store.applyRemote([
      change('routine', routine.id, stamp(FAR), routinePayload(routine.id, 'Renombrada')),
    ]);
    const detail = await repos.routines.getById(routine.id);
    expect(detail?.name).toBe('Renombrada');
    expect(detail?.days).toHaveLength(1);
  });
});

describe('sync store: first login', () => {
  it('moves every local-user row to the account without queuing it again', async () => {
    const { driver, repos, store } = await setup();
    const routine = await repos.routines.create({ name: 'R' });
    await repos.exercises.create({ name: 'Mío', muscleGroup: 'chest', equipment: 'cable' });
    await driver.run('DELETE FROM sync_outbox');
    await store.assignAccount('acc-1');
    expect(await store.pendingCount()).toBe(0);
    expect((await store.getState()).accountId).toBe('acc-1');
    expect(
      await driver.all(
        `SELECT "id" FROM routines WHERE "ownerId" <> 'acc-1' OR "authorId" <> 'acc-1'`,
      ),
    ).toEqual([]);
    expect(await driver.all(`SELECT 1 FROM exercises WHERE "ownerId" = 'local-user'`)).toEqual([]);
    expect((await repos.routines.getById(routine.id))?.authorId).toBe('acc-1');
  });
});
