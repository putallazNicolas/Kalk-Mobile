import { epley, kgToLb, lbToKg, newId, normalizeText, nowIso } from './index';

describe('utils', () => {
  it('newId returns unique UUID v7 strings that sort by creation order', () => {
    const re = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    const list = Array.from({ length: 5000 }, () => newId());
    expect(new Set(list).size).toBe(5000);
    for (const id of list) expect(id).toMatch(re);
    expect([...list].sort()).toEqual(list);
  });

  it('newId encodes the timestamp and stays monotonic when the clock repeats or goes back', () => {
    const t = Date.UTC(2030, 0, 1);
    const a = newId(t);
    const b = newId(t);
    const c = newId(t - 5000);
    expect(parseInt(a.replace('-', '').slice(0, 12), 16)).toBe(t);
    expect(a < b).toBe(true);
    expect(b < c).toBe(true);
  });

  it('nowIso returns an ISO string, honoring an injected clock', () => {
    expect(nowIso(() => new Date('2026-01-02T03:04:05.000Z'))).toBe('2026-01-02T03:04:05.000Z');
    expect(nowIso()).toMatch(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/);
  });

  it('normalizeText lowercases and strips accents', () => {
    expect(normalizeText('Bíceps Ñandú CURL')).toBe('biceps nandu curl');
    expect(normalizeText('')).toBe('');
  });

  it('converts between kg and lb', () => {
    expect(lbToKg(1)).toBeCloseTo(0.45359237, 10);
    expect(kgToLb(0.45359237)).toBeCloseTo(1, 10);
    expect(kgToLb(100)).toBeCloseTo(220.462262, 5);
    expect(lbToKg(kgToLb(82.5))).toBeCloseTo(82.5, 10);
    expect(kgToLb(0)).toBe(0);
  });

  it('epley follows w * (1 + reps / 30)', () => {
    expect(epley(100, 10)).toBeCloseTo(133.3333, 3);
    expect(epley(100, 5)).toBeCloseTo(116.6667, 3);
    expect(epley(100, 1)).toBe(100);
    expect(epley(100, 0)).toBe(0);
    expect(epley(100, -3)).toBe(0);
    expect(epley(0, 8)).toBe(0);
  });
});
