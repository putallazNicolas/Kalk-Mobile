import { compareHlc, formatHlc, nextHlc, parseHlc } from './hlc';

const T = Date.UTC(2026, 11, 6, 14, 2, 11, 120);

describe('hlc', () => {
  it('formats and parses the documented shape', () => {
    expect(formatHlc(T, 3, 'dev-1')).toBe('2026-12-06T14:02:11.120Z#0003@dev-1');
    expect(parseHlc('2026-12-06T14:02:11.120Z#0003@dev-1')).toEqual({
      ms: T,
      counter: 3,
      deviceId: 'dev-1',
    });
    expect(parseHlc('nope')).toBeUndefined();
  });

  it('starts at counter 0 and counts inside the same millisecond', () => {
    const a = nextHlc(undefined, T, undefined, 'd');
    const b = nextHlc(a, T, undefined, 'd');
    const c = nextHlc(b, T + 1, undefined, 'd');
    expect([a, b, c]).toEqual([
      '2026-12-06T14:02:11.120Z#0000@d',
      '2026-12-06T14:02:11.120Z#0001@d',
      '2026-12-06T14:02:11.121Z#0000@d',
    ]);
  });

  it('never goes backwards when the phone clock does', () => {
    const a = nextHlc(undefined, T, undefined, 'd');
    const b = nextHlc(a, T - 60_000, undefined, 'd');
    expect(compareHlc(b, a)).toBeGreaterThan(0);
  });

  it('is pulled forward by the server time (the doc example)', () => {
    const slow = Date.UTC(2026, 11, 6, 13, 58, 30);
    const server = Date.UTC(2026, 11, 6, 13, 59, 50);
    const first = nextHlc(undefined, slow, server, 'B');
    expect(first).toBe('2026-12-06T13:59:50.000Z#0000@B');
    expect(nextHlc(first, slow, server, 'B')).toBe('2026-12-06T13:59:50.000Z#0001@B');
  });

  it('rolls to the next millisecond when the counter overflows', () => {
    const last = formatHlc(T, 9999, 'd');
    expect(nextHlc(last, T, undefined, 'd')).toBe(formatHlc(T + 1, 0, 'd'));
  });

  it('compares as plain strings, the device id breaking exact ties', () => {
    expect(compareHlc(formatHlc(T, 0, 'A'), formatHlc(T, 0, 'B'))).toBeLessThan(0);
    expect(compareHlc(formatHlc(T, 2, 'A'), formatHlc(T, 10, 'A'))).toBeLessThan(0);
    expect(compareHlc(formatHlc(T, 0, 'A'), formatHlc(T + 1, 0, 'A'))).toBeLessThan(0);
    expect(compareHlc(formatHlc(T, 0, 'A'), formatHlc(T, 0, 'A'))).toBe(0);
  });
});
