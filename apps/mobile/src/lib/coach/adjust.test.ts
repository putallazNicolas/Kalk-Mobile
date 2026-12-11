import { describe, expect, it } from '@jest/globals';
import type { ProgramDoc } from '@gym/core';

import { describeAdjustments, listAdjustments } from './adjust';

type Ex = ProgramDoc['weeks'][number]['days'][number]['exercises'][number];

const ex = (id: string, exerciseId: string, reps = '5', weightKg?: number): Ex => ({
  id,
  exerciseId,
  repsMode: 'same' as const,
  plannedSets: [0, 1, 2].map(() => ({ reps, ...(weightKg ? { weightKg } : {}) })),
});

const doc = (...exercises: Ex[]): ProgramDoc => ({
  name: 'Fuerza',
  weeks: [{ id: 'w1', days: [{ id: 'd1', name: 'Piernas A', groups: [], exercises }] }],
  exercises: [],
});

const names: Record<string, string> = {
  squat: 'Sentadilla',
  press: 'Prensa 45°',
  rdl: 'Peso muerto',
};
const nameOf = (id: string) => names[id] ?? id;

describe('adjustments against the program', () => {
  const base = doc(ex('a', 'squat', '5', 95), ex('b', 'rdl'));

  it('is equal when nothing changed', () => {
    const list = listAdjustments(base, doc(ex('a', 'squat', '5', 95), ex('b', 'rdl')));
    expect(list).toEqual([]);
    expect(describeAdjustments(list, nameOf, 'kg')).toEqual({
      count: 0,
      text: 'Igual al programa',
    });
  });

  it('says the load of the first change and counts them', () => {
    const list = listAdjustments(base, doc(ex('a', 'squat', '5', 100), ex('b', 'rdl', '8')));
    expect(describeAdjustments(list, nameOf, 'kg')).toEqual({
      count: 2,
      text: 'Sentadilla 100 kg · 2 ajustes',
    });
  });

  it('pairs a removed and an added exercise as a replacement', () => {
    const list = listAdjustments(base, doc(ex('c', 'press'), ex('b', 'rdl')));
    expect(list).toHaveLength(1);
    expect(describeAdjustments(list, nameOf, 'kg').text).toBe(
      'Prensa 45° en lugar de sentadilla · 1 ajuste',
    );
  });

  it('describes an added, a removed and a reordered exercise', () => {
    expect(
      describeAdjustments(
        listAdjustments(base, doc(...base.weeks[0]!.days[0]!.exercises, ex('c', 'press'))),
        nameOf,
        'kg',
      ).text,
    ).toBe('Suma prensa 45° · 1 ajuste');
    expect(describeAdjustments(listAdjustments(base, doc(ex('b', 'rdl'))), nameOf, 'kg').text).toBe(
      'Sin sentadilla · 1 ajuste',
    );
    expect(
      describeAdjustments(
        listAdjustments(base, doc(ex('b', 'rdl'), ex('a', 'squat', '5', 95))),
        nameOf,
        'kg',
      ).text,
    ).toBe('Otro orden en Piernas A · 1 ajuste');
  });

  it('shows the load in the display unit', () => {
    const list = listAdjustments(base, doc(ex('a', 'squat', '5', 100), ex('b', 'rdl')));
    expect(describeAdjustments(list, nameOf, 'lb').text).toBe('Sentadilla 220,5 lb · 1 ajuste');
  });
});
