import {
  BOOTSTRAP_FULL_WORKOUTS,
  SYNC_PUSH_MAX_CHANGES,
  type AuthSession,
  type SyncBootstrapResponse,
  type SyncChange,
  type SyncPullResponse,
  type SyncPushResponse,
  type SyncWorkoutResponse,
  type WorkoutDigest,
} from '@gym/core';
import { env } from 'cloudflare:workers';
import { describe, expect, it, vi } from 'vitest';
import { DIGEST_RECOMPUTE_BUDGET } from '../src/digests';
import { makeHarness, START, type Harness } from './helpers';

const EMAIL = 'ana@example.com';

function stamp(counter: number, device = 'A'): string {
  return `${new Date(START).toISOString()}#${String(counter).padStart(4, '0')}@${device}`;
}

function client(h: Harness, session: AuthSession) {
  const headers = {
    Authorization: `Bearer ${session.accessToken}`,
    'Content-Type': 'application/json',
  };
  return {
    async push(changes: SyncChange[]): Promise<SyncPushResponse> {
      const res = await h.request('/sync/push', {
        method: 'POST',
        headers,
        body: JSON.stringify({ deviceId: 'A', changes }),
      });
      expect(res.status).toBe(200);
      return (await res.json()) as SyncPushResponse;
    },
    bootstrapRaw(query: string): Promise<Response> {
      return h.request(`/sync/bootstrap${query}`, { headers });
    },
    async bootstrap(cursor?: string, limit?: number): Promise<SyncBootstrapResponse> {
      const q = new URLSearchParams();
      if (cursor) q.set('cursor', cursor);
      if (limit) q.set('limit', String(limit));
      const res = await this.bootstrapRaw(`?${q.toString()}`);
      expect(res.status).toBe(200);
      return (await res.json()) as SyncBootstrapResponse;
    },
    /** Pages until hasMore is false. */
    async bootstrapAll(limit?: number) {
      const pages: SyncBootstrapResponse[] = [];
      let cursor: string | undefined;
      do {
        const page = await this.bootstrap(cursor, limit);
        pages.push(page);
        cursor = page.hasMore ? page.cursor : undefined;
        expect(page.hasMore).toBe(page.cursor !== undefined);
      } while (cursor);
      return {
        pages,
        changes: pages.flatMap((p) => p.changes),
        digests: pages.flatMap((p) => p.digests),
      };
    },
    pull(since: number): Promise<Response> {
      return h.request(`/sync/pull?since=${since}`, { headers });
    },
    workout(id: string): Promise<Response> {
      return h.request(`/sync/workouts/${id}`, { headers });
    },
  };
}

type Client = ReturnType<typeof client>;

const wid = (i: number) => `w-${String(i).padStart(3, '0')}`;

const weRow = (i: number): Record<string, unknown> => ({
  id: `we-${i}`,
  workoutId: wid(i),
  exerciseId: 'ex-1',
  order: 0,
  origin: 'added',
  skipped: false,
  plannedSets: 0,
  plannedReps: '',
  plannedSetReps: [],
});

const setRow = (
  i: number,
  setIndex: number,
  weightKg: number,
  reps: number,
): Record<string, unknown> => ({
  id: `ws-${i}-${setIndex}`,
  workoutExerciseId: `we-${i}`,
  setIndex,
  source: 'added',
  weightKg,
  reps,
  completed: true,
});

/** Workout `i` started `i` hours after START: a higher i is a newer workout. */
function workoutRows(
  i: number,
  counter: { n: number },
  opts: { unfinished?: boolean } = {},
): SyncChange[] {
  const id = wid(i);
  const startedAt = new Date(START + i * 3600_000).toISOString();
  const row = (
    entity: SyncChange['entity'],
    rowId: string,
    payload: Record<string, unknown>,
  ): SyncChange => ({
    entity,
    id: rowId,
    updatedAt: stamp(counter.n++),
    deletedAt: null,
    payload,
    workoutId: id,
  });
  return [
    row('workout', id, {
      id,
      kind: 'free',
      name: `Entreno ${i}`,
      startedAt,
      ...(opts.unfinished ? {} : { finishedAt: startedAt }),
    }),
    row('workoutExercise', `we-${i}`, weRow(i)),
    row('workoutSet', `ws-${i}-0`, setRow(i, 0, 60, 8)),
    row('workoutSet', `ws-${i}-1`, setRow(i, 1, 62.5, 6)),
  ];
}

/** Not-history rows: no workoutId. */
function plainRows(counter: { n: number }): SyncChange[] {
  const row = (
    entity: SyncChange['entity'],
    id: string,
    payload: Record<string, unknown>,
  ): SyncChange => ({
    entity,
    id,
    updatedAt: stamp(counter.n++),
    deletedAt: null,
    payload,
  });
  return [
    row('exercise', 'ex-1', { name: 'Sentadilla' }),
    row('routine', 'r-1', { name: 'Push Pull' }),
    row('accessory', 'acc-1', { name: 'Cinturón' }),
    row('setting', 'weight.unit', { value: 'kg' }),
  ];
}

/** Pushes rows in batches of 500 and returns when all are accepted. */
async function pushAll(c: Client, rows: SyncChange[]) {
  for (let i = 0; i < rows.length; i += SYNC_PUSH_MAX_CHANGES) {
    const res = await c.push(rows.slice(i, i + SYNC_PUSH_MAX_CHANGES));
    expect(res.results.every((r) => r.status === 'accepted')).toBe(true);
  }
}

/** An account with `n` workouts (history first, then the not-history rows). */
async function seed(c: Client, n: number, opts: { unfinishedIndex?: number } = {}) {
  const counter = { n: 0 };
  const rows: SyncChange[] = [];
  for (let i = 0; i < n; i++) {
    rows.push(...workoutRows(i, counter, { unfinished: i === opts.unfinishedIndex }));
  }
  rows.push(...plainRows(counter));
  await pushAll(c, rows);
}

async function dirtyIds(): Promise<string[]> {
  const { results } = await env.DB.prepare(
    'SELECT workout_id FROM workout_digests WHERE dirty = 1 ORDER BY workout_id',
  ).all<{ workout_id: string }>();
  return results.map((r) => r.workout_id);
}

async function setup() {
  const h = makeHarness();
  const session = await h.login(EMAIL);
  return { h, session, c: client(h, session) };
}

describe('bootstrap of a big account', () => {
  it('sends 4 workouts complete, 196 workout rows + digests, and every not-history row', async () => {
    const { c } = await setup();
    await seed(c, 200);
    const all = await c.bootstrapAll(100);

    const count = (entity: string) => all.changes.filter((r) => r.entity === entity).length;
    expect(count('workout')).toBe(200);
    expect(count('workoutExercise')).toBe(BOOTSTRAP_FULL_WORKOUTS);
    expect(count('workoutSet')).toBe(BOOTSTRAP_FULL_WORKOUTS * 2);
    expect(all.changes.filter((r) => r.workoutId && r.entity !== 'workout').length).toBe(
      BOOTSTRAP_FULL_WORKOUTS * 3,
    );
    // The complete ones are the 4 newest (w-196..w-199).
    const full = new Set(
      all.changes.filter((r) => r.entity === 'workoutSet').map((r) => r.workoutId),
    );
    expect([...full].sort()).toEqual([196, 197, 198, 199].map(wid));
    // Every not-history row is there.
    for (const [entity, id] of [
      ['exercise', 'ex-1'],
      ['routine', 'r-1'],
      ['accessory', 'acc-1'],
      ['setting', 'weight.unit'],
    ]) {
      expect(all.changes.some((r) => r.entity === entity && r.id === id)).toBe(true);
    }
    // 196 digests, one per older workout, none for the complete ones, all current.
    expect(all.digests).toHaveLength(200 - BOOTSTRAP_FULL_WORKOUTS);
    expect(new Set(all.digests.map((d) => d.workoutId)).size).toBe(196);
    expect(all.digests.some((d) => full.has(d.workoutId))).toBe(false);
    // Only the complete workouts may still wait for a digest nobody needs.
    expect(await dirtyIds()).toEqual([196, 197, 198, 199].map(wid));
    // Several pages, the same `since` and the real total on all of them.
    expect(all.pages.length).toBeGreaterThan(2);
    expect(new Set(all.pages.map((p) => p.since)).size).toBe(1);
    expect(all.pages.every((p) => p.totalWorkouts === 200)).toBe(true);
    expect(all.pages.at(-1)?.cursor).toBeUndefined();
  });

  it('pages with no gaps or repeats, in server order, at any page size', async () => {
    const { c } = await setup();
    await seed(c, 30);
    const expected = (await c.bootstrapAll(500)).changes.map((r) => r.serverSeq);
    expect(expected.length).toBeGreaterThan(30);
    for (const limit of [1, 7, 50]) {
      const got = (await c.bootstrapAll(limit)).changes.map((r) => r.serverSeq);
      expect(got).toEqual(expected);
      expect(new Set(got).size).toBe(got.length);
      expect([...got].sort((a, b) => a - b)).toEqual(got);
    }
  });

  it('sends an unfinished workout complete even when it is old', async () => {
    const { c } = await setup();
    await seed(c, 12, { unfinishedIndex: 2 });
    const all = await c.bootstrapAll();
    const sets = new Set(
      all.changes.filter((r) => r.entity === 'workoutSet').map((r) => r.workoutId),
    );
    expect([...sets].sort()).toEqual([wid(2), wid(8), wid(9), wid(10), wid(11)]);
    expect(all.digests.some((d) => d.workoutId === wid(2))).toBe(false);
  });

  it('sends no tombstones', async () => {
    const { c } = await setup();
    await seed(c, 2);
    await c.push([
      {
        entity: 'setting',
        id: 'gone',
        updatedAt: stamp(5000),
        deletedAt: START_ISO,
        payload: { v: 1 },
      },
      {
        entity: 'workoutSet',
        id: 'ws-0-0',
        updatedAt: stamp(5001),
        deletedAt: START_ISO,
        payload: null,
      },
    ]);
    const all = await c.bootstrapAll();
    expect(all.changes.some((r) => r.deletedAt !== null)).toBe(false);
    expect(all.changes.some((r) => r.id === 'gone' || r.id === 'ws-0-0')).toBe(false);
  });

  it('handles an empty account', async () => {
    const { c } = await setup();
    const page = await c.bootstrap();
    expect(page).toMatchObject({
      changes: [],
      digests: [],
      hasMore: false,
      since: 0,
      totalWorkouts: 0,
    });
  });
});

const START_ISO = new Date(START).toISOString();

describe('bootstrap snapshot', () => {
  it('leaves a row changed after the first page to the incremental pull', async () => {
    const { c } = await setup();
    await seed(c, 3);
    const first = await c.bootstrap(undefined, 5);
    expect(first.hasMore).toBe(true);
    const since = first.since;
    // The setting is among the last rows (seeded after the history): it is still ahead of the cursor.
    await c.push([
      {
        entity: 'setting',
        id: 'weight.unit',
        updatedAt: stamp(9000),
        deletedAt: null,
        payload: { value: 'lb' },
      },
    ]);
    const rest: SyncBootstrapResponse[] = [first];
    let cursor = first.cursor;
    while (cursor) {
      const page = await c.bootstrap(cursor, 5);
      rest.push(page);
      cursor = page.cursor;
    }
    const all = rest.flatMap((p) => p.changes);
    expect(all.some((r) => r.id === 'weight.unit')).toBe(false);
    expect(rest.every((p) => p.since === since)).toBe(true);
    const pulled = (await (await c.pull(since)).json()) as SyncPullResponse;
    const setting = pulled.changes.find((r) => r.id === 'weight.unit');
    expect(setting?.payload).toEqual({ value: 'lb' });
    expect(setting?.serverSeq).toBeGreaterThan(since);
  });
});

describe('digests', () => {
  it('recomputes an old workout digest when one of its sets changes', async () => {
    const { c } = await setup();
    await seed(c, 8);
    const before = (await c.bootstrapAll()).digests.find((d) => d.workoutId === wid(0));
    expect(before?.totalSets).toBe(2);
    const res = await c.push([
      {
        entity: 'workoutSet',
        id: 'ws-0-2',
        updatedAt: stamp(7000),
        deletedAt: null,
        payload: setRow(0, 2, 65, 5),
        workoutId: wid(0),
      },
    ]);
    expect(res.results[0]?.status).toBe('accepted');
    const after = (await c.bootstrapAll()).digests.find((d) => d.workoutId === wid(0));
    expect(after?.totalSets).toBe(3);
    // The other digests are untouched.
    const other = (await c.bootstrapAll()).digests.find((d) => d.workoutId === wid(1));
    expect(other?.totalSets).toBe(2);
  });

  it('removes the digest when its workout is deleted', async () => {
    const { c } = await setup();
    await seed(c, 6);
    const count = async () =>
      (await env.DB.prepare('SELECT COUNT(*) AS n FROM workout_digests').first<{ n: number }>())?.n;
    expect(await count()).toBe(6);
    await c.push([
      {
        entity: 'workout',
        id: wid(0),
        updatedAt: stamp(8000),
        deletedAt: START_ISO,
        payload: null,
      },
    ]);
    expect(await count()).toBe(5);
    const all = await c.bootstrapAll();
    expect(all.digests.some((d) => d.workoutId === wid(0))).toBe(false);
    expect(all.changes.some((r) => r.id === wid(0))).toBe(false);
  });

  it('recomputes at most the budget per push, oldest first, and bootstrap finishes the rest', async () => {
    const { c } = await setup();
    const total = DIGEST_RECOMPUTE_BUDGET + 12;
    await seed(c, total);
    // Same timestamps everywhere, so "oldest first" falls back to workout id: the last 12 wait.
    const waiting = Array.from({ length: 12 }, (_, k) => wid(DIGEST_RECOMPUTE_BUDGET + k));
    expect(await dirtyIds()).toEqual(waiting);

    // A bootstrap page computes up to the budget again; 12 < 25, so it finishes and serves.
    const page = await c.bootstrap();
    // The 4 complete workouts need no digest, so those stay as they were.
    expect(await dirtyIds()).toEqual([33, 34, 35, 36].map(wid));
    expect(page.digests.length + BOOTSTRAP_FULL_WORKOUTS).toBeLessThanOrEqual(total);
    const all = await c.bootstrapAll();
    expect(all.digests).toHaveLength(total - BOOTSTRAP_FULL_WORKOUTS);
  });

  it('answers empty pages with hasMore and the same cursor while a backlog remains', async () => {
    const { c } = await setup();
    const total = DIGEST_RECOMPUTE_BUDGET * 2 + 10;
    await seed(c, total);
    // Re-flag everything to build a backlog bigger than two budgets.
    await env.DB.prepare('UPDATE workout_digests SET dirty = 1').run();
    expect((await dirtyIds()).length).toBe(total);

    const p1 = await c.bootstrap();
    expect(p1).toMatchObject({ changes: [], digests: [], hasMore: true });
    expect((await dirtyIds()).length).toBe(total - DIGEST_RECOMPUTE_BUDGET);
    const p2 = await c.bootstrap(p1.cursor);
    expect(p2).toMatchObject({ changes: [], hasMore: true, cursor: p1.cursor });
    expect((await dirtyIds()).length).toBe(total - 2 * DIGEST_RECOMPUTE_BUDGET);
    // Third call: 6 of this page's workouts left (the 4 complete ones need no digest): done, served.
    const p3 = await c.bootstrap(p2.cursor);
    expect(p3.changes.length).toBeGreaterThan(0);
    expect(await dirtyIds()).toHaveLength(BOOTSTRAP_FULL_WORKOUTS);
    const all = await c.bootstrapAll();
    expect(all.digests).toHaveLength(total - BOOTSTRAP_FULL_WORKOUTS);
    expect(all.changes.filter((r) => r.entity === 'workout')).toHaveLength(total);
  });

  it('serves a digest that has a WorkoutDigest shape', async () => {
    const { c } = await setup();
    await seed(c, 6);
    const d = (await c.bootstrapAll()).digests[0] as WorkoutDigest;
    expect(d).toMatchObject({ version: 1, kind: 'free' });
    expect(d.name).toMatch(/^Entreno \d$/);
    expect(typeof d.startedAt).toBe('string');
  });
});

describe('robustness', () => {
  it('sends a workout whose digest throws complete, and the bootstrap is not wedged', async () => {
    const { c } = await setup();
    await seed(c, 8);
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // A completed set whose accessoryIds is not a list: the digest code throws on it.
    const res = await c.push([
      {
        entity: 'workoutSet',
        id: 'ws-1-9',
        updatedAt: stamp(7500),
        deletedAt: null,
        payload: { ...setRow(1, 9, 50, 5), accessoryIds: 5 },
        workoutId: wid(1),
      },
    ]);
    expect(res.results[0]?.status).toBe('accepted');
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();

    // Stored clean, with no payload: it will not be retried on every request.
    const stored = await env.DB.prepare(
      'SELECT payload, dirty FROM workout_digests WHERE workout_id = ?',
    )
      .bind(wid(1))
      .first<{ payload: string | null; dirty: number }>();
    expect(stored).toEqual({ payload: null, dirty: 0 });

    const all = await c.bootstrapAll();
    expect(all.digests.some((d) => d.workoutId === wid(1))).toBe(false);
    expect(all.digests.map((d) => d.workoutId).sort()).toEqual([wid(0), wid(2), wid(3)]);
    // Workout 1 came complete: its row and all its children.
    const mine = all.changes.filter((r) => r.workoutId === wid(1)).map((r) => r.id);
    expect(mine.sort()).toEqual(['we-1', 'ws-1-0', 'ws-1-1', 'ws-1-9', wid(1)].sort());
    expect(new Set(all.changes.map((r) => r.id)).size).toBe(all.changes.length);
  });

  it('never sends a history row without workout_id as a not-history row', async () => {
    const { c, session } = await setup();
    await seed(c, 6);
    for (const [entity, id] of [
      ['workoutSet', 'legacy-set'],
      ['workoutExercise', 'legacy-we'],
      ['workoutGroup', 'legacy-group'],
      ['workoutSetAccessory', 'legacy-set:acc'],
    ]) {
      await env.DB.prepare(
        `INSERT INTO sync_rows (entity, id, owner_id, payload, updated_at, device_id, server_seq)
         VALUES (?, ?, ?, '{}', 'x', 'd', 2)`,
      )
        .bind(entity, id, session.user.id)
        .run();
    }
    const all = await c.bootstrapAll();
    expect(all.changes.some((r) => r.id.startsWith('legacy-'))).toBe(false);
    // Real not-history rows are still all there.
    expect(all.changes.some((r) => r.entity === 'exercise')).toBe(true);
  });

  it('is not starved by pushes that keep coming during the bootstrap', async () => {
    const { c } = await setup();
    await seed(c, 40);
    await env.DB.prepare('UPDATE workout_digests SET dirty = 1').run();

    let calls = 0;
    let cursor: string | undefined;
    let served: SyncBootstrapResponse | undefined;
    while (!served) {
      // Changes after the snapshot: they re-flag digests that were already clean, every single call.
      await env.DB.prepare(
        'UPDATE workout_digests SET dirty = 1, dirty_seq = 1000000 WHERE dirty = 0',
      ).run();
      await c.push([
        {
          entity: 'workoutSet',
          id: `ws-30-${100 + calls}`,
          updatedAt: stamp(8100 + calls),
          deletedAt: null,
          payload: setRow(30, 100 + calls, 40, 5),
          workoutId: wid(30),
        },
      ]);
      const page = await c.bootstrap(cursor, undefined);
      calls++;
      expect(calls).toBeLessThanOrEqual(4);
      if (page.changes.length > 0) served = page;
      cursor = page.cursor;
    }
    // 36 older workouts: 25 + 11 in two calls, then served (3 calls at most with the empty page).
    expect(calls).toBeLessThanOrEqual(3);
    expect(served.digests).toHaveLength(36);
    // Rows pushed after `since` are not in the snapshot: they arrive through the incremental pull.
    expect(served.changes.some((r) => r.id.startsWith('ws-30-1'))).toBe(false);
  });
});

describe('push: workoutId', () => {
  it('rejects a live workout or scoped row without workoutId, and a mismatched workout id', async () => {
    const { c } = await setup();
    const base = { updatedAt: stamp(1), deletedAt: null, payload: { a: 1 } };
    const res = await c.push([
      { ...base, entity: 'workout', id: 'w-1' },
      { ...base, entity: 'workoutExercise', id: 'we-1' },
      { ...base, entity: 'workoutGroup', id: 'g-1' },
      { ...base, entity: 'workoutSet', id: 's-1' },
      { ...base, entity: 'workoutSetAccessory', id: 's-1:a-1' },
      { ...base, entity: 'workout', id: 'w-2', workoutId: 'w-other' },
      { ...base, entity: 'workout', id: 'w-3', workoutId: 'w-3' },
      { ...base, entity: 'setting', id: 'k' },
    ]);
    expect(res.results.map((r) => [r.status, r.reason])).toEqual([
      ['rejected', 'missing_workout_id'],
      ['rejected', 'missing_workout_id'],
      ['rejected', 'missing_workout_id'],
      ['rejected', 'missing_workout_id'],
      ['rejected', 'missing_workout_id'],
      ['rejected', 'invalid_workout_id'],
      ['accepted', undefined],
      ['accepted', undefined],
    ]);
  });

  it('stores workout_id, and a tombstone without it keeps the stored one', async () => {
    const { c } = await setup();
    await c.push(workoutRows(1, { n: 0 }));
    const read = () =>
      env.DB.prepare('SELECT workout_id, deleted_at FROM sync_rows WHERE id = ?')
        .bind('ws-1-0')
        .first<{ workout_id: string | null; deleted_at: string | null }>();
    expect((await read())?.workout_id).toBe(wid(1));
    await c.push([
      {
        entity: 'workoutSet',
        id: 'ws-1-0',
        updatedAt: stamp(500),
        deletedAt: START_ISO,
        payload: null,
      },
    ]);
    const row = await read();
    expect(row?.deleted_at).not.toBeNull();
    expect(row?.workout_id).toBe(wid(1));
    // ...and it flagged that workout's digest, so it was recomputed without the deleted set.
    const d = await env.DB.prepare(
      'SELECT payload, dirty FROM workout_digests WHERE workout_id = ?',
    )
      .bind(wid(1))
      .first<{ payload: string; dirty: number }>();
    expect(d?.dirty).toBe(0);
    expect((JSON.parse(d?.payload ?? '{}') as WorkoutDigest).totalSets).toBe(1);
  });

  it('pull carries workoutId on history rows only', async () => {
    const { c } = await setup();
    await seed(c, 1);
    const pulled = (await (await c.pull(0)).json()) as SyncPullResponse;
    for (const r of pulled.changes) {
      const history = ['workout', 'workoutExercise', 'workoutSet'].includes(r.entity);
      expect(r.workoutId).toBe(history ? wid(0) : undefined);
    }
  });
});

describe('GET /sync/workouts/:id', () => {
  it('returns every live row of the workout and nothing else', async () => {
    const { c } = await setup();
    await seed(c, 3);
    await c.push([
      {
        entity: 'workoutSet',
        id: 'ws-1-1',
        updatedAt: stamp(6000),
        deletedAt: START_ISO,
        payload: null,
      },
    ]);
    const res = await c.workout(wid(1));
    expect(res.status).toBe(200);
    const body = (await res.json()) as SyncWorkoutResponse;
    expect(body.changes.map((r) => r.id).sort()).toEqual(['we-1', 'ws-1-0', wid(1)].sort());
    expect(body.changes.every((r) => r.workoutId === wid(1) && r.deletedAt === null)).toBe(true);
    expect(body.changes.find((r) => r.entity === 'workout')?.payload).toMatchObject({
      name: 'Entreno 1',
    });
    expect(body.serverTime).toBe(START_ISO);
    const seqs = body.changes.map((r) => r.serverSeq);
    expect([...seqs].sort((a, b) => a - b)).toEqual(seqs);
  });

  it('answers 404 not_found for a missing, deleted or foreign workout, and a bad id', async () => {
    const { h, c } = await setup();
    await seed(c, 2);
    await c.push([
      {
        entity: 'workout',
        id: wid(1),
        updatedAt: stamp(6000),
        deletedAt: START_ISO,
        payload: null,
      },
    ]);
    const other = client(h, await h.login('bea@example.com'));
    await other.push(workoutRows(7, { n: 0 }));

    for (const id of ['nope', wid(1), wid(7), 'bad%20id']) {
      const res = await c.workout(id);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: 'not_found' });
    }
    // The owner still gets their own, and the other user cannot see it in bootstrap either.
    expect((await c.workout(wid(0))).status).toBe(200);
    expect((await other.workout(wid(0))).status).toBe(404);
    const theirs = await other.bootstrapAll();
    expect(theirs.changes.every((r) => r.workoutId === wid(7) || r.workoutId === undefined)).toBe(
      true,
    );
    expect(theirs.changes.some((r) => r.id === wid(0))).toBe(false);
  });

  it('requires a token', async () => {
    const { h } = await setup();
    expect((await h.request('/sync/workouts/w-1')).status).toBe(401);
    expect((await h.request('/sync/bootstrap')).status).toBe(401);
  });
});

describe('validation', () => {
  it('rejects a bad cursor or limit with 400 invalid_request', async () => {
    const { c } = await setup();
    const enc = (v: unknown) =>
      btoa(JSON.stringify(v)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    for (const query of [
      '?cursor=garbage!!',
      `?cursor=${btoa('not json')}`,
      `?cursor=${enc({ v: 2, since: 0, after: 0, full: [] })}`,
      `?cursor=${enc({ v: 1, since: -1, after: 0, full: [] })}`,
      `?cursor=${enc({ v: 1, since: 0, after: 1.5, full: [] })}`,
      `?cursor=${enc({ v: 1, since: 0, after: 0, full: [1] })}`,
      `?cursor=${enc({ v: 1, since: 0, after: 0, full: ['bad id'] })}`,
      `?cursor=${enc({ v: 1, since: 0, after: 0, full: Array.from({ length: 60 }, (_, i) => `w${i}`) })}`,
      '?limit=0',
      '?limit=501',
      '?limit=abc',
    ]) {
      const res = await c.bootstrapRaw(query);
      expect(res.status, query).toBe(400);
      expect(await res.json()).toEqual({ error: 'invalid_request' });
    }
  });

  it('deleting the account removes the digests too', async () => {
    const { h, session, c } = await setup();
    await seed(c, 3);
    expect((await h.authed('/account', 'DELETE', session)).status).toBe(200);
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM workout_digests').first<{
      n: number;
    }>();
    expect(n?.n).toBe(0);
  });
});
