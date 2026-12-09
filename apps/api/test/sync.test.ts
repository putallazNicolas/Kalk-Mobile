import {
  HLC_MAX_DRIFT_MS,
  SYNC_PULL_MAX_LIMIT,
  SYNC_PUSH_MAX_CHANGES,
  type AuthSession,
  type SyncChange,
  type SyncPullResponse,
  type SyncPushResponse,
} from '@gym/core';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { makeHarness, START, type Harness } from './helpers';

const EMAIL = 'ana@example.com';

/** HLC stamp `seconds` after the harness start time. */
function stamp(seconds: number, device: string, counter = 0): string {
  return `${new Date(START + seconds * 1000).toISOString()}#${String(counter).padStart(4, '0')}@${device}`;
}

function set(id: string, weightKg: number, updatedAt: string, workoutId = 'w1'): SyncChange {
  return {
    entity: 'workoutSet',
    id,
    updatedAt,
    deletedAt: null,
    payload: { weightKg, reps: 8 },
    workoutId,
  };
}

function tombstone(entity: SyncChange['entity'], id: string, updatedAt: string): SyncChange {
  return { entity, id, updatedAt, deletedAt: new Date(START).toISOString(), payload: null };
}

/** A phone: one device id talking to the API with its own token. */
function phone(h: Harness, session: AuthSession, deviceId: string) {
  const headers = {
    Authorization: `Bearer ${session.accessToken}`,
    'Content-Type': 'application/json',
  };
  return {
    async push(changes: SyncChange[]): Promise<SyncPushResponse> {
      const res = await h.request('/sync/push', {
        method: 'POST',
        headers,
        body: JSON.stringify({ deviceId, changes }),
      });
      expect(res.status).toBe(200);
      return (await res.json()) as SyncPushResponse;
    },
    pull(since = 0, limit?: number): Promise<Response> {
      const q = `since=${since}${limit === undefined ? '' : `&limit=${limit}`}`;
      return h.request(`/sync/pull?${q}`, { headers });
    },
    async pullAll(): Promise<SyncPullResponse['changes']> {
      const all: SyncPullResponse['changes'] = [];
      let since = 0;
      for (;;) {
        const page = (await (await this.pull(since)).json()) as SyncPullResponse;
        all.push(...page.changes);
        since = page.nextSince;
        if (!page.hasMore) return all;
      }
    },
  };
}

async function twoPhones(h: Harness) {
  const session = await h.login(EMAIL);
  return { a: phone(h, session, 'A'), b: phone(h, session, 'B'), session };
}

function payloadOf(changes: SyncPullResponse['changes'], id: string) {
  return changes.find((c) => c.id === id);
}

describe('auth on /sync', () => {
  it('requires a valid token', async () => {
    const h = makeHarness();
    expect((await h.request('/sync/pull')).status).toBe(401);
    const res = await h.request('/sync/push', { method: 'POST', body: '{}' });
    expect(res.status).toBe(401);
  });
});

describe('push', () => {
  it('stores rows, answers accepted with increasing serverSeq and serverTime', async () => {
    const h = makeHarness();
    const { a } = await twoPhones(h);
    const res = await a.push([set('s1', 60, stamp(1, 'A')), set('s2', 62.5, stamp(2, 'A'))]);
    expect(res.results.map((r) => r.status)).toEqual(['accepted', 'accepted']);
    expect(res.results[0]?.serverSeq).toBe(1);
    expect(res.results[1]?.serverSeq).toBe(2);
    expect(res.serverTime).toBe(new Date(START).toISOString());
    const pulled = await a.pullAll();
    expect(pulled).toHaveLength(2);
    expect(payloadOf(pulled, 's2')?.payload).toEqual({ weightKg: 62.5, reps: 8 });
  });

  it('rejects more than the batch limit with too_many_changes', async () => {
    const h = makeHarness();
    const { a, session } = await twoPhones(h);
    const many = Array.from({ length: SYNC_PUSH_MAX_CHANGES + 1 }, (_, i) =>
      set(`s${i}`, 1, stamp(1, 'A')),
    );
    const res = await h.request('/sync/push', {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.accessToken}` },
      body: JSON.stringify({ deviceId: 'A', changes: many }),
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'too_many_changes' });
    expect(await a.pullAll()).toHaveLength(0);
  });

  it('rejects a malformed body as invalid_request', async () => {
    const h = makeHarness();
    const s = await h.login(EMAIL);
    const res = await h.request('/sync/push', {
      method: 'POST',
      headers: { Authorization: `Bearer ${s.accessToken}` },
      body: JSON.stringify({ changes: [] }),
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_request' });
  });

  it('rejects invalid entity, id, stamp and payload without failing the rest of the batch', async () => {
    const h = makeHarness();
    const { a } = await twoPhones(h);
    const bad = [
      { ...set('s1', 1, stamp(1, 'A')), entity: 'banana' },
      set('bad id with spaces', 1, stamp(1, 'A')),
      set('s3', 1, 'not-a-stamp'),
      set('s4', 1, '2026-13-45T99:99:99.000Z#0000@A'),
      { ...set('s5', 1, stamp(1, 'A')), payload: null },
      { ...set('s6', 1, stamp(1, 'A')), payload: [1, 2] },
      'garbage',
    ] as unknown as SyncChange[];
    const res = await a.push([...bad, set('good', 60, stamp(1, 'A'))]);
    expect(res.results.slice(0, 7).every((r) => r.status === 'rejected')).toBe(true);
    expect(res.results[0]?.reason).toBe('unknown_entity');
    expect(res.results[1]?.reason).toBe('invalid_id');
    expect(res.results[2]?.reason).toBe('invalid_stamp');
    expect(res.results[3]?.reason).toBe('invalid_stamp');
    expect(res.results[4]?.reason).toBe('invalid_payload');
    expect(res.results[7]?.status).toBe('accepted');
    const pulled = await a.pullAll();
    expect(pulled.map((c) => c.id)).toEqual(['good']);
  });

  it('accepts composite ids and setting keys', async () => {
    const h = makeHarness();
    const { a } = await twoPhones(h);
    const res = await a.push([
      {
        entity: 'workoutSetAccessory',
        id: 'set-1:acc-1',
        updatedAt: stamp(1, 'A'),
        deletedAt: null,
        payload: { x: 1 },
        workoutId: 'w1',
      },
      {
        entity: 'setting',
        id: 'weight.unit',
        updatedAt: stamp(1, 'A'),
        deletedAt: null,
        payload: { value: 'kg' },
      },
    ]);
    expect(res.results.map((r) => r.status)).toEqual(['accepted', 'accepted']);
  });

  it('ignores an ownerId inside the payload: the owner is the token user', async () => {
    const h = makeHarness();
    const { a, session } = await twoPhones(h);
    await a.push([
      {
        entity: 'workout',
        id: 'w1',
        updatedAt: stamp(1, 'A'),
        deletedAt: null,
        payload: { ownerId: 'someone-else' },
        workoutId: 'w1',
      },
    ]);
    const row = await env.DB.prepare('SELECT owner_id FROM sync_rows WHERE id = ?')
      .bind('w1')
      .first<{ owner_id: string }>();
    expect(row?.owner_id).toBe(session.user.id);
  });
});

describe('last write wins per row (two phones)', () => {
  it('keeps the later stamp when both edit the same row offline, whatever arrives first', async () => {
    const h = makeHarness();
    const { a, b } = await twoPhones(h);
    await a.push([set('s1', 60, stamp(0, 'A'))]);
    // Both edit offline: A at +60 s, B at +90 s. B syncs first, then A.
    const rb = await b.push([set('s1', 65, stamp(90, 'B'))]);
    expect(rb.results[0]?.status).toBe('accepted');
    const ra = await a.push([set('s1', 62.5, stamp(60, 'A'))]);
    expect(ra.results[0]?.status).toBe('stale');
    expect(ra.results[0]?.serverSeq).toBe(rb.results[0]?.serverSeq);
    expect(payloadOf(await a.pullAll(), 's1')?.payload).toEqual({ weightKg: 65, reps: 8 });
  });

  it('keeps both edits when the phones changed different rows', async () => {
    const h = makeHarness();
    const { a, b } = await twoPhones(h);
    await a.push([set('s1', 60, stamp(10, 'A'))]);
    await b.push([set('s2', 70, stamp(5, 'B'))]);
    const all = await b.pullAll();
    expect(all.map((c) => c.id).sort()).toEqual(['s1', 's2']);
  });

  it('breaks an exact time tie by counter and then device id, the same on every order', async () => {
    const h = makeHarness();
    const { a, b } = await twoPhones(h);
    const sa = stamp(10, 'A');
    const sb = stamp(10, 'B');
    await a.push([set('s1', 1, sa)]);
    const res = await b.push([set('s1', 2, sb)]);
    expect(res.results[0]?.status).toBe('accepted'); // "…@B" > "…@A"
    const late = await a.push([set('s1', 1, sa)]);
    expect(late.results[0]?.status).toBe('stale');
    expect(payloadOf(await a.pullAll(), 's1')?.payload).toMatchObject({ weightKg: 2 });
  });

  it('delete on one phone vs edit on the other: the later stamp decides', async () => {
    const h = makeHarness();
    const { a, b } = await twoPhones(h);
    await a.push([set('s1', 60, stamp(0, 'A')), set('s2', 60, stamp(0, 'A'))]);
    h.clock.now += 15 * 60 * 1000; // the phones sync later: their stamps are in the past
    // s1: A deletes at +10 min, B edits at +5 min -> deleted.
    // s2: A deletes at +10 min, B edits at +12 min -> edit wins and the row lives again.
    await a.push([
      tombstone('workoutSet', 's1', stamp(600, 'A')),
      tombstone('workoutSet', 's2', stamp(600, 'A')),
    ]);
    const rb = await b.push([set('s1', 61, stamp(300, 'B')), set('s2', 61, stamp(720, 'B'))]);
    expect(rb.results.map((r) => r.status)).toEqual(['stale', 'accepted']);
    const all = await a.pullAll();
    const s1 = payloadOf(all, 's1');
    expect(s1?.deletedAt).not.toBeNull();
    expect(s1?.payload).toBeNull();
    const s2 = payloadOf(all, 's2');
    expect(s2?.deletedAt).toBeNull();
    expect(s2?.payload).toMatchObject({ weightKg: 61 });
  });

  it('keeps tombstones as rows (never a physical delete)', async () => {
    const h = makeHarness();
    const { a } = await twoPhones(h);
    await a.push([set('s1', 60, stamp(0, 'A'))]);
    await a.push([tombstone('workoutSet', 's1', stamp(1, 'A'))]);
    const row = await env.DB.prepare('SELECT deleted_at, payload FROM sync_rows WHERE id = ?')
      .bind('s1')
      .first<{ deleted_at: string | null; payload: string | null }>();
    expect(row?.deleted_at).not.toBeNull();
    expect(row?.payload).toBeNull();
  });

  it('resolves several edits of one row inside the same batch', async () => {
    const h = makeHarness();
    const { a } = await twoPhones(h);
    const res = await a.push([
      set('s1', 1, stamp(5, 'A')),
      set('s1', 3, stamp(9, 'A')),
      set('s1', 2, stamp(7, 'A')),
      set('s1', 3, stamp(9, 'A')),
    ]);
    expect(res.results.map((r) => r.status)).toEqual(['accepted', 'accepted', 'stale', 'accepted']);
    expect(res.results[3]?.serverSeq).toBe(res.results[1]?.serverSeq);
    expect(payloadOf(await a.pullAll(), 's1')?.payload).toMatchObject({ weightKg: 3 });
  });
});

describe('idempotency', () => {
  it('a resent batch is accepted with the same serverSeq and bumps nothing', async () => {
    const h = makeHarness();
    const { a } = await twoPhones(h);
    const batch = [set('s1', 60, stamp(1, 'A')), set('s2', 61, stamp(2, 'A'))];
    const first = await a.push(batch);
    const seqBefore = await env.DB.prepare('SELECT seq FROM users').first<{ seq: number }>();
    const again = await a.push(batch);
    expect(again.results.map((r) => r.status)).toEqual(['accepted', 'accepted']);
    expect(again.results.map((r) => r.serverSeq)).toEqual(first.results.map((r) => r.serverSeq));
    const seqAfter = await env.DB.prepare('SELECT seq FROM users').first<{ seq: number }>();
    expect(seqAfter?.seq).toBe(seqBefore?.seq);
    expect(await a.pullAll()).toHaveLength(2);
  });
});

describe('clock skew', () => {
  it('clamps a stamp from the far future so it cannot win forever', async () => {
    const h = makeHarness();
    const { a, b } = await twoPhones(h);
    const nextYear = new Date(START + 365 * 24 * 3600 * 1000).toISOString();
    const skewed = await a.push([set('s1', 1, `${nextYear}#0000@A`)]);
    expect(skewed.results[0]?.status).toBe('accepted');
    const row = await env.DB.prepare('SELECT updated_at FROM sync_rows WHERE id = ?')
      .bind('s1')
      .first<{ updated_at: string }>();
    expect(row?.updated_at).toBe(`${new Date(START).toISOString()}#0000@A`);
    // An honest edit made a minute later now wins, which would be impossible without the clamp.
    h.clock.now += 60_000;
    const honest = await b.push([set('s1', 2, stamp(60, 'B'))]);
    expect(honest.results[0]?.status).toBe('accepted');
    expect(payloadOf(await a.pullAll(), 's1')?.payload).toMatchObject({ weightKg: 2 });
  });

  it('leaves a stamp within the allowed drift untouched', async () => {
    const h = makeHarness();
    const { a } = await twoPhones(h);
    const ahead = `${new Date(START + HLC_MAX_DRIFT_MS).toISOString()}#0001@A`;
    await a.push([set('s1', 1, ahead)]);
    const row = await env.DB.prepare('SELECT updated_at FROM sync_rows').first<{
      updated_at: string;
    }>();
    expect(row?.updated_at).toBe(ahead);
  });
});

describe('ownership', () => {
  it("rejects another user's row, never overwrites it and never shows it in pull", async () => {
    const h = makeHarness();
    const ana = await h.login(EMAIL);
    const bea = await h.login('bea@example.com');
    const a = phone(h, ana, 'A');
    const b = phone(h, bea, 'B');
    await a.push([set('shared-id', 60, stamp(0, 'A'))]);
    const res = await b.push([
      set('shared-id', 999, stamp(100, 'B')),
      set('own', 5, stamp(1, 'B')),
    ]);
    expect(res.results.map((r) => r.status)).toEqual(['rejected', 'accepted']);
    expect(res.results[0]?.reason).toBe('not_owner');
    expect((await b.pullAll()).map((c) => c.id)).toEqual(['own']);
    expect(payloadOf(await a.pullAll(), 'shared-id')?.payload).toMatchObject({ weightKg: 60 });
  });

  it('keeps serverSeq counters independent per user', async () => {
    const h = makeHarness();
    const ana = phone(h, await h.login(EMAIL), 'A');
    const bea = phone(h, await h.login('bea@example.com'), 'B');
    await ana.push([set('a1', 1, stamp(0, 'A')), set('a2', 1, stamp(0, 'A'))]);
    const r = await bea.push([set('b1', 1, stamp(0, 'B'))]);
    expect(r.results[0]?.serverSeq).toBe(1);
  });

  it('account deletion removes the synced rows too', async () => {
    const h = makeHarness();
    const { a, session } = await twoPhones(h);
    await a.push([set('s1', 60, stamp(0, 'A'))]);
    expect((await h.authed('/account', 'DELETE', session)).status).toBe(200);
    const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM sync_rows').first<{ n: number }>();
    expect(row?.n).toBe(0);
  });
});

describe('pull', () => {
  it('returns only rows after the cursor, ordered, with nextSince and hasMore', async () => {
    const h = makeHarness();
    const { a } = await twoPhones(h);
    await a.push(Array.from({ length: 5 }, (_, i) => set(`s${i}`, i, stamp(i, 'A'))));
    const page1 = (await (await a.pull(0, 2)).json()) as SyncPullResponse;
    expect(page1.changes.map((c) => c.serverSeq)).toEqual([1, 2]);
    expect(page1).toMatchObject({ nextSince: 2, hasMore: true });
    const page3 = (await (await a.pull(4, 2)).json()) as SyncPullResponse;
    expect(page3.changes.map((c) => c.serverSeq)).toEqual([5]);
    expect(page3).toMatchObject({ nextSince: 5, hasMore: false });
    const empty = (await (await a.pull(5)).json()) as SyncPullResponse;
    expect(empty).toMatchObject({ changes: [], nextSince: 5, hasMore: false });
    expect(empty.serverTime).toBe(new Date(START).toISOString());
  });

  it('shows an updated row again with a higher serverSeq', async () => {
    const h = makeHarness();
    const { a } = await twoPhones(h);
    await a.push([set('s1', 1, stamp(0, 'A')), set('s2', 1, stamp(0, 'A'))]);
    await a.push([set('s1', 2, stamp(5, 'A'))]);
    const page = (await (await a.pull(2)).json()) as SyncPullResponse;
    expect(page.changes.map((c) => [c.id, c.serverSeq])).toEqual([['s1', 3]]);
  });

  it('validates since and limit', async () => {
    const h = makeHarness();
    const { a } = await twoPhones(h);
    for (const [since, limit] of [
      ['-1', 10],
      ['abc', 10],
      [0, 0],
      [0, SYNC_PULL_MAX_LIMIT + 1],
    ] as const) {
      const res = await a.pull(since as number, limit);
      expect(res.status).toBe(400);
    }
  });

  it('pages through 3,000 sets pushed in batches of 500 with no gaps or repeats', async () => {
    const h = makeHarness();
    const { a, b } = await twoPhones(h);
    const total = 3000;
    for (let start = 0; start < total; start += SYNC_PUSH_MAX_CHANGES) {
      const batch = Array.from({ length: SYNC_PUSH_MAX_CHANGES }, (_, k) =>
        set(`set-${String(start + k).padStart(5, '0')}`, start + k, stamp(1, 'A', start + k)),
      );
      const res = await a.push(batch);
      expect(res.results.every((r) => r.status === 'accepted')).toBe(true);
    }
    const pages: number[] = [];
    const seen: number[] = [];
    let since = 0;
    for (;;) {
      const page = (await (await b.pull(since)).json()) as SyncPullResponse;
      pages.push(page.changes.length);
      seen.push(...page.changes.map((c) => c.serverSeq));
      since = page.nextSince;
      if (!page.hasMore) break;
    }
    expect(pages).toEqual([500, 500, 500, 500, 500, 500]);
    expect(seen).toEqual(Array.from({ length: total }, (_, i) => i + 1));
  });
});
