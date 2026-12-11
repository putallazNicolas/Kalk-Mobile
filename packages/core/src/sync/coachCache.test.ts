import { createCoachCache } from './coachCache';
import type { CoachResult } from './coachClient';

const ok = <T>(value: T): CoachResult<T> => ({ ok: true, value });
const fail = (reason: 'offline' | 'unauthorized' | 'not_found' | 'rate_limited' | 'error') =>
  ({ ok: false, reason }) as const;

function setup() {
  let now = Date.parse('2026-12-11T10:00:00.000Z');
  const cache = createCoachCache({ nowMs: () => now, maxEntries: 2 });
  return { cache, advance: (ms: number) => (now += ms) };
}

describe('coach cache', () => {
  it('returns fresh data with its fetch time', async () => {
    const { cache } = setup();
    expect(await cache.load('students', async () => ok(['ana']))).toEqual({
      ok: true,
      value: { data: ['ana'], fetchedAt: '2026-12-11T10:00:00.000Z', stale: false },
    });
  });

  it('serves the last answer marked stale when it cannot ask, with the old time', async () => {
    const { cache, advance } = setup();
    await cache.load('students', async () => ok(['ana']));
    advance(60_000);
    for (const reason of ['offline', 'rate_limited', 'error'] as const) {
      expect(await cache.load('students', async () => fail(reason))).toEqual({
        ok: true,
        value: { data: ['ana'], fetchedAt: '2026-12-11T10:00:00.000Z', stale: true },
      });
    }
    // A later success is fresh again, with the new time.
    const again = await cache.load('students', async () => ok(['ana', 'bea']));
    expect(again).toEqual({
      ok: true,
      value: { data: ['ana', 'bea'], fetchedAt: '2026-12-11T10:01:00.000Z', stale: false },
    });
  });

  it('fails when offline with nothing remembered', async () => {
    const { cache } = setup();
    expect(await cache.load('students', async () => fail('offline'))).toEqual(fail('offline'));
  });

  it('never shows an entry after not_found (link ended) or unauthorized (logged out)', async () => {
    const { cache } = setup();
    await cache.load('a', async () => ok(1));
    await cache.load('b', async () => ok(2));
    expect(await cache.load('a', async () => fail('not_found'))).toEqual(fail('not_found'));
    expect(cache.peek('a')).toBeNull();
    expect(cache.peek('b')).not.toBeNull();
    expect(await cache.load('b', async () => fail('unauthorized'))).toEqual(fail('unauthorized'));
    expect(cache.peek('b')).toBeNull();
  });

  it('peek is always stale; invalidate and clear drop entries; the oldest go first', async () => {
    const { cache } = setup();
    await cache.load('s:1', async () => ok(1));
    await cache.load('s:2', async () => ok(2));
    expect(cache.peek('s:1')).toEqual({
      data: 1,
      fetchedAt: '2026-12-11T10:00:00.000Z',
      stale: true,
    });
    await cache.load('s:3', async () => ok(3));
    expect(cache.peek('s:1')).toBeNull();
    cache.invalidate('s:2');
    expect(cache.peek('s:2')).toBeNull();
    expect(cache.peek('s:3')).not.toBeNull();
    cache.clear();
    expect(cache.peek('s:3')).toBeNull();
  });
});
