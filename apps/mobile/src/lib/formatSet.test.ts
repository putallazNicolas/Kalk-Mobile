import { describe, expect, it } from '@jest/globals';

import { formatSet, setParts } from './formatSet';

describe('formatSet', () => {
  it('writes the unit in kg and lb', () => {
    expect(formatSet({ weightKg: 10, reps: 11 }, 'kg')).toBe('10 kg × 11');
    expect(formatSet({ weightKg: 10, reps: 11 }, 'lb')).toBe('22 lb × 11');
    expect(formatSet({ weightKg: 45.359237, reps: 5 }, 'lb')).toBe('100 lb × 5');
  });

  it('uses the decimal comma and thousands dot', () => {
    expect(formatSet({ weightKg: 17.5, reps: 8 }, 'kg')).toBe('17,5 kg × 8');
    expect(formatSet({ weightKg: 1200, reps: 1 }, 'kg')).toBe('1.200 kg × 1');
  });

  it('shows a time, with the load when there is one', () => {
    expect(formatSet({ durationSeconds: 45 }, 'kg')).toBe('0:45');
    expect(formatSet({ durationSeconds: 45, weightKg: 0 }, 'kg')).toBe('0:45');
    expect(formatSet({ durationSeconds: 45, weightKg: 10 }, 'kg')).toBe('10 kg × 0:45');
    expect(formatSet({ durationSeconds: 45, weightKg: 10 }, 'lb')).toBe('22 lb × 0:45');
  });

  it('writes bodyweight reps without a weight', () => {
    expect(formatSet({ reps: 12 }, 'kg')).toBe('12 reps');
    expect(formatSet({ weightKg: 0, reps: 12 }, 'kg')).toBe('12 reps');
    expect(formatSet({ weightKg: 10 }, 'kg')).toBe('10 kg × —');
    expect(formatSet({}, 'kg')).toBe('—');
  });

  it('has a compact variant for narrow cells', () => {
    expect(formatSet({ weightKg: 20, reps: 11 }, 'kg', { compact: true })).toBe('20kg×11');
    expect(formatSet({ weightKg: 20, reps: 11 }, 'lb', { compact: true })).toBe('44,1lb×11');
    expect(formatSet({ reps: 12 }, 'kg', { compact: true })).toBe('12');
    expect(formatSet({ durationSeconds: 45 }, 'kg', { compact: true })).toBe('0:45');
  });

  it('gives the parts for a styled unit', () => {
    expect(setParts({ weightKg: 20, reps: 11 }, 'kg')).toEqual({
      weight: '20',
      unit: 'kg',
      value: '11',
      bodyweightReps: false,
    });
  });
});
