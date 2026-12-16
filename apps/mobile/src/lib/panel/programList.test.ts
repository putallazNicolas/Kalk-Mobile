import { describe, expect, it } from '@jest/globals';

import { programMeta, routineEdited } from './programList';

const day = (n: number) => ({ exercises: Array.from({ length: n }) }) as never;

describe('program list texts', () => {
  it('counts days and exercises with singular and plural', () => {
    expect(programMeta({ days: [] })).toBe('Sin días todavía');
    expect(programMeta({ days: [day(1)] })).toBe('1 día · 1 ejercicio');
    expect(programMeta({ days: [day(4), day(4), day(4), day(4)] })).toBe('4 días · 16 ejercicios');
  });

  it('says when it was last edited', () => {
    const now = new Date('2026-12-15T15:00:00').getTime();
    expect(routineEdited('2026-12-15T09:00:00', now)).toBe('editado hoy');
    expect(routineEdited('2026-12-14T09:00:00', now)).toBe('editado ayer');
    expect(routineEdited('2026-12-10T09:00:00', now)).toBe('editado hace 5 días');
    expect(routineEdited('2026-12-01T09:00:00', now)).toBe('editado hace 2 semanas');
  });
});
