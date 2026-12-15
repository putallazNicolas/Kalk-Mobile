import { describe, expect, it } from '@jest/globals';
import type { PlannedExercise, RoutineDayDetail } from '@gym/core';

import { cellText, fieldsOf, listCells, moveCell, parseCell } from './cells';

const ex = (id: string, over: Partial<PlannedExercise> = {}): PlannedExercise =>
  ({
    id,
    dayId: 'd',
    exerciseId: `x-${id}`,
    order: 0,
    repsMode: 'same',
    plannedSets: [{ reps: '10' }, { reps: '10' }, { reps: '10' }],
    ...over,
  }) as PlannedExercise;
const timed = (id: string) =>
  ex(id, {
    plannedSets: [
      { reps: '', durationSeconds: 45 },
      { reps: '', durationSeconds: 45 },
    ],
  });
const dayOf = (id: string, exercises: PlannedExercise[]) =>
  ({ id, name: id, exercises, groups: [] }) as unknown as RoutineDayDetail;

const days = [dayOf('A', [ex('a1'), timed('a2')]), dayOf('B', [ex('b1')])];

describe('cell order and moves', () => {
  it('lists sets, reps (or duration) and kg per exercise, day by day', () => {
    expect(listCells(days).map((c) => `${c.plannedId}.${c.field}`)).toEqual([
      'a1.sets',
      'a1.reps',
      'a1.kg',
      'a2.sets',
      'a2.duration',
      'a2.kg',
      'b1.sets',
      'b1.reps',
      'b1.kg',
    ]);
    expect(fieldsOf(timed('t'))).toEqual(['sets', 'duration', 'kg']);
  });

  it('Tab / Shift+Tab walk the list and stop at the edges', () => {
    const first = listCells(days)[0]!;
    expect(moveCell(days, first, 'prev')).toBeNull();
    expect(moveCell(days, first, 'next')).toMatchObject({ plannedId: 'a1', field: 'reps' });
    const lastOfA = { dayId: 'A', plannedId: 'a2', field: 'kg' as const };
    expect(moveCell(days, lastOfA, 'next')).toMatchObject({
      dayId: 'B',
      plannedId: 'b1',
      field: 'sets',
    });
    const last = listCells(days).at(-1)!;
    expect(moveCell(days, last, 'next')).toBeNull();
  });

  it('Enter goes down the same column, treating reps and duration as one, and into the next day', () => {
    const reps = { dayId: 'A', plannedId: 'a1', field: 'reps' as const };
    expect(moveCell(days, reps, 'down')).toMatchObject({ plannedId: 'a2', field: 'duration' });
    const dur = { dayId: 'A', plannedId: 'a2', field: 'duration' as const };
    expect(moveCell(days, dur, 'down')).toMatchObject({
      dayId: 'B',
      plannedId: 'b1',
      field: 'reps',
    });
    expect(moveCell(days, dur, 'up')).toMatchObject({ plannedId: 'a1', field: 'reps' });
    expect(moveCell(days, { dayId: 'B', plannedId: 'b1', field: 'kg' }, 'down')).toBeNull();
    expect(moveCell(days, { dayId: 'Z', plannedId: 'nope', field: 'kg' }, 'next')).toBeNull();
  });
});

describe('cell text', () => {
  it('shows values and flags mixed ones', () => {
    expect(cellText(ex('a'), 'sets')).toEqual({ text: '3', mixed: false });
    expect(cellText(ex('a'), 'kg')).toEqual({ text: '', mixed: false });
    const mix = ex('m', {
      plannedSets: [
        { reps: '5', weightKg: 80.5 },
        { reps: '3', weightKg: 90 },
      ],
    });
    expect(cellText(mix, 'reps')).toEqual({ text: '5 · 3', mixed: true });
    expect(cellText(mix, 'kg')).toEqual({ text: '80,5 · 90', mixed: true });
    expect(cellText(timed('t'), 'duration')).toEqual({ text: '0:45', mixed: false });
  });
});

describe('parseCell', () => {
  const patchSets = (r: ReturnType<typeof parseCell>) => (r.ok ? r.patch.plannedSets : null);

  it('sets: 1..20, extends by copying the last set and truncates', () => {
    expect(patchSets(parseCell(ex('a'), 'sets', '5'))).toHaveLength(5);
    expect(patchSets(parseCell(ex('a'), 'sets', ' 1 '))).toHaveLength(1);
    for (const bad of ['0', '21', '', 'x', '2,5', '-1']) {
      expect(parseCell(ex('a'), 'sets', bad)).toEqual({ ok: false, error: 'Entre 1 y 20 series.' });
    }
    const w = ex('w', { plannedSets: [{ reps: '5', weightKg: 100 }] });
    expect(patchSets(parseCell(w, 'sets', '2'))).toEqual([
      { reps: '5', weightKg: 100 },
      { reps: '5', weightKg: 100 },
    ]);
  });

  it('reps: normalized like the phone, applied to every set, keeps weight', () => {
    const w = ex('w', {
      plannedSets: [
        { reps: '5', weightKg: 100 },
        { reps: '3', weightKg: 100 },
      ],
    });
    const r = parseCell(w, 'reps', ' 8 - 10 ');
    expect(r.ok && r.patch.repsMode).toBe('same');
    expect(patchSets(r)).toEqual([
      { reps: '8-10', weightKg: 100 },
      { reps: '8-10', weightKg: 100 },
    ]);
    expect(patchSets(parseCell(ex('a'), 'reps', 'amrap'))![0]!.reps).toBe('AMRAP');
    expect(parseCell(ex('a'), 'reps', '  ').ok).toBe(false);
    expect(parseCell(ex('a'), 'reps', 'x'.repeat(13)).ok).toBe(false);
  });

  it('kg: accepts comma and dot, empty clears, rejects negatives and nonsense', () => {
    expect(patchSets(parseCell(ex('a'), 'kg', '82,5'))![2]!.weightKg).toBe(82.5);
    expect(patchSets(parseCell(ex('a'), 'kg', '82.5'))![0]!.weightKg).toBe(82.5);
    expect(patchSets(parseCell(ex('a'), 'kg', '0'))![0]!.weightKg).toBe(0);
    const w = ex('w', { plannedSets: [{ reps: '5', weightKg: 100 }] });
    expect(patchSets(parseCell(w, 'kg', ''))).toEqual([{ reps: '5' }]);
    for (const bad of ['-5', 'abc', '1001', '1,2,3'])
      expect(parseCell(w, 'kg', bad).ok).toBe(false);
  });

  it('duration: seconds or m:ss, rounded to the step, within range', () => {
    const t = timed('t');
    expect(patchSets(parseCell(t, 'duration', '90'))![0]!.durationSeconds).toBe(90);
    expect(patchSets(parseCell(t, 'duration', '1:30'))![1]!.durationSeconds).toBe(90);
    expect(patchSets(parseCell(t, 'duration', '47 s'))![0]!.durationSeconds).toBe(45);
    expect(patchSets(parseCell(t, 'duration', '10:00'))![0]!.durationSeconds).toBe(600);
    for (const bad of ['4', '601', '', 'x', '1:75'])
      expect(parseCell(t, 'duration', bad).ok).toBe(false);
  });
});
