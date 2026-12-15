import { describe, expect, it } from '@jest/globals';

import {
  copiedToast,
  dayCopyName,
  fitName,
  namesLabel,
  pastedToast,
  routineCopyName,
} from './clipboard';

describe('toast texts', () => {
  it('lists names in Spanish', () => {
    expect(namesLabel(['Press banca'])).toBe('Press banca');
    expect(namesLabel(['Press banca', 'Remo con barra'])).toBe('Press banca y Remo con barra');
    expect(namesLabel(['A', 'B', 'C'])).toBe('A, B y C');
    expect(namesLabel(['A', 'B', 'C', 'D'])).toBe('4 ejercicios');
  });

  it('matches the S13 / W4 copy', () => {
    const items = [{ name: 'Press banca' }, { name: 'Remo con barra' }] as never;
    const clip = { kind: 'exercises', sourceDayName: 'Torso A', items, groups: [] } as never;
    expect(pastedToast(clip, 'Torso B')).toBe('Pegado: Press banca y Remo con barra en Torso B');
    expect(copiedToast({ ...(clip as object), kind: 'day' } as never)).toBe('Copiado: Torso A');
  });
});

describe('names', () => {
  it('builds copy names within 40 characters', () => {
    expect(dayCopyName('Piernas A')).toBe('Piernas A (copia)');
    expect(routineCopyName('Fuerza 4 días', 'Lautaro')).toBe('Fuerza 4 días · Lautaro');
    expect(routineCopyName('Fuerza 4 días')).toBe('Fuerza 4 días (copia)');
    expect(routineCopyName('Fuerza 4 días', '   ')).toBe('Fuerza 4 días (copia)');
    const long = routineCopyName('Hipertrofia de tren superior y trapecio avanzada', 'Lautaro');
    expect(long.length).toBeLessThanOrEqual(40);
    expect(long.endsWith(' · Lautaro')).toBe(true);
    expect(fitName('x'.repeat(60), ' (copia)')).toHaveLength(40);
  });
});
