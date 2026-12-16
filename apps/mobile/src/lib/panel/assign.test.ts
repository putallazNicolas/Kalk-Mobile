import { describe, expect, it } from '@jest/globals';
import type { PlannedExercise, ProgramDoc } from '@gym/core';

import {
  applyPercent,
  changesOf,
  editCell,
  groupPrograms,
  moveAssignCell,
  parsePercent,
  programFor,
  roundKg,
  type Overrides,
} from './assign';

const ex = (id: string, kg?: number, sets = 3): PlannedExercise =>
  ({
    id,
    dayId: 'd1',
    exerciseId: `e-${id}`,
    order: 0,
    repsMode: 'same',
    plannedSets: Array.from({ length: sets }, () => ({
      reps: '10',
      ...(kg === undefined ? {} : { weightKg: kg }),
    })),
  }) as PlannedExercise;

const squat = ex('p1', 100);
const row = ex('p2', 60);
const plank = ex('p3');
const days = [{ id: 'd1', exercises: [squat, row, plank] }] as never;
const none: Overrides = {};

describe('editCell', () => {
  it('overrides kg for one student and leaves the others alone', () => {
    const r = editCell(none, { studentId: 'a', plannedId: 'p1', column: 'kg' }, squat, '90');
    expect(r.ok && r.overrides.a?.p1?.plannedSets.map((s) => s.weightKg)).toEqual([90, 90, 90]);
    expect(r.ok && r.overrides.b).toBeUndefined();
  });

  it('typing the program value again clears the override', () => {
    const first = editCell(none, { studentId: 'a', plannedId: 'p1', column: 'kg' }, squat, '90');
    if (!first.ok) throw new Error('expected ok');
    const back = editCell(
      first.overrides,
      { studentId: 'a', plannedId: 'p1', column: 'kg' },
      squat,
      '100',
    );
    expect(back.ok && changesOf(back.overrides, 'a')).toBe(0);
  });

  it('series and reps follow the builder rules', () => {
    const sets = editCell(none, { studentId: 'a', plannedId: 'p1', column: 'sets' }, squat, '4');
    expect(sets.ok && sets.overrides.a?.p1?.plannedSets).toHaveLength(4);
    const bad = editCell(none, { studentId: 'a', plannedId: 'p1', column: 'sets' }, squat, '99');
    expect(bad.ok).toBe(false);
    const reps = editCell(none, { studentId: 'a', plannedId: 'p1', column: 'reps' }, squat, '8-10');
    expect(reps.ok && reps.overrides.a?.p1?.plannedSets[0]?.reps).toBe('8-10');
  });
});

describe('percent', () => {
  it('parses signs and the minus sign', () => {
    expect(parsePercent('-10%')).toBe(-10);
    expect(parsePercent('+5 %')).toBe(5);
    expect(parsePercent('−10%')).toBe(-10);
    expect(parsePercent('10')).toBeNull();
    expect(parsePercent('abc%')).toBeNull();
  });

  it('rounds to half kilos and skips exercises without weight', () => {
    expect(roundKg(76.4)).toBe(76.5);
    const next = applyPercent(none, 'a', days, -10);
    expect(next.a?.p1?.plannedSets[0]?.weightKg).toBe(90);
    expect(next.a?.p2?.plannedSets[0]?.weightKg).toBe(54);
    expect(next.a?.p3).toBeUndefined();
  });

  it('does not compound when applied twice', () => {
    const once = applyPercent(none, 'a', days, -10);
    const twice = applyPercent(once, 'a', days, -10);
    expect(twice.a?.p1?.plannedSets[0]?.weightKg).toBe(90);
  });
});

describe('programFor and groupPrograms', () => {
  const doc: ProgramDoc = {
    name: 'Fuerza',
    exercises: [],
    weeks: [
      {
        id: 'w1',
        days: [
          {
            id: 'd1',
            name: 'A',
            groups: [],
            exercises: [
              {
                id: 'p1',
                exerciseId: 'e1',
                repsMode: 'same',
                plannedSets: [{ reps: '10', weightKg: 100 }],
              },
            ],
          },
        ],
      },
    ],
  } as never;

  it('puts the student sets in the program', () => {
    const r = editCell(none, { studentId: 'a', plannedId: 'p1', column: 'kg' }, squat, '80');
    if (!r.ok) throw new Error('expected ok');
    const mine = programFor(doc, r.overrides.a);
    expect(mine.weeks[0]?.days[0]?.exercises[0]?.plannedSets[0]?.weightKg).toBe(80);
    expect(doc.weeks[0]?.days[0]?.exercises[0]?.plannedSets[0]?.weightKg).toBe(100);
  });

  it('one call for the students without changes, one for the adjusted', () => {
    const r = editCell(none, { studentId: 'b', plannedId: 'p1', column: 'kg' }, squat, '80');
    if (!r.ok) throw new Error('expected ok');
    const groups = groupPrograms(
      [{ userId: 'a' }, { userId: 'b' }, { userId: 'c' }],
      doc,
      r.overrides,
    );
    expect(groups.map((g) => g.students.map((s) => s.userId))).toEqual([['a', 'c'], ['b']]);
  });
});

describe('moveAssignCell', () => {
  const rows = [squat, row, plank];
  const ids = ['a', 'b'];
  const at = (studentId: string, plannedId: string, column: 'sets' | 'reps' | 'kg') => ({
    studentId,
    plannedId,
    column,
  });

  it('Tab goes right, across students, and wraps to the next exercise', () => {
    expect(moveAssignCell(rows, ids, at('a', 'p1', 'sets'), 'next')).toEqual(at('a', 'p1', 'reps'));
    expect(moveAssignCell(rows, ids, at('a', 'p1', 'kg'), 'next')).toEqual(at('b', 'p1', 'sets'));
    expect(moveAssignCell(rows, ids, at('b', 'p1', 'kg'), 'next')).toEqual(at('a', 'p2', 'sets'));
  });

  it('Shift+Tab goes back and stops at the first cell', () => {
    expect(moveAssignCell(rows, ids, at('b', 'p1', 'sets'), 'prev')).toEqual(at('a', 'p1', 'kg'));
    expect(moveAssignCell(rows, ids, at('a', 'p1', 'sets'), 'prev')).toBeNull();
  });

  it('Enter goes down the same column and stops at the last exercise', () => {
    expect(moveAssignCell(rows, ids, at('b', 'p1', 'kg'), 'down')).toEqual(at('b', 'p2', 'kg'));
    expect(moveAssignCell(rows, ids, at('b', 'p3', 'kg'), 'down')).toBeNull();
    expect(moveAssignCell(rows, ids, at('b', 'p2', 'kg'), 'up')).toEqual(at('b', 'p1', 'kg'));
  });
});
