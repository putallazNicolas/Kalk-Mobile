import { describe, expect, it } from '@jest/globals';

import {
  isSendShortcut,
  neighbourWorkout,
  profileColumns,
  programLine,
  topRecord,
} from './profile';

describe('profile helpers', () => {
  it('picks the layout by width', () => {
    expect(profileColumns(1024)).toBe('two');
    expect(profileColumns(1279)).toBe('two');
    expect(profileColumns(1280)).toBe('three');
    expect(profileColumns(1920)).toBe('three');
  });

  it('writes the program line without weeks', () => {
    expect(programLine(4, '2026-12-02T15:00:00')).toBe('4 días · asignada el 2 dic');
    expect(programLine(1)).toBe('1 día');
  });

  it('moves between workouts with the arrows and stops at the edges', () => {
    const ids = ['a', 'b', 'c'];
    expect(neighbourWorkout(ids, 'a', 'down')).toBe('b');
    expect(neighbourWorkout(ids, 'c', 'down')).toBe('c');
    expect(neighbourWorkout(ids, 'a', 'up')).toBe('a');
    expect(neighbourWorkout(ids, null, 'down')).toBe('a');
    expect(neighbourWorkout(ids, 'zzz', 'up')).toBe('a');
    expect(neighbourWorkout([], null, 'down')).toBeNull();
  });

  it('finds the heaviest record', () => {
    expect(topRecord([])).toBeNull();
    const recs = [
      { exerciseId: 'a', maxWeightKg: { value: 100 } },
      { exerciseId: 'b', maxWeightKg: { value: 190 } },
      { exerciseId: 'c' },
    ] as never;
    expect(topRecord(recs)).toEqual({ exerciseId: 'b', kg: 190 });
  });

  it('Ctrl or Cmd + Enter sends; plain Enter does not', () => {
    expect(isSendShortcut({ key: 'Enter', ctrlKey: true })).toBe(true);
    expect(isSendShortcut({ key: 'Enter', metaKey: true })).toBe(true);
    expect(isSendShortcut({ key: 'Enter' })).toBe(false);
    expect(isSendShortcut({ key: 'a', ctrlKey: true })).toBe(false);
  });
});
