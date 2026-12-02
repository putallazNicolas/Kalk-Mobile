import type { MovementPattern } from '@gym/core';

/** Chip labels of the movement picker in Crear/Editar ejercicio (S9 §4, see docs/DECISIONS.md). */
export const MOVEMENT_LABELS: Record<MovementPattern, string> = {
  push_upper: 'Empuje de torso',
  pull: 'Tracción',
  push_lower: 'Empuje de pierna',
  hinge: 'Peso muerto',
  squat: 'Sentadilla',
  isolation: 'Aislado',
};

/** Plural, for "where it shows by default" in Perfil (design/AC1). */
const PLURAL_LABELS: Record<MovementPattern, string> = {
  push_upper: 'Empujes de torso',
  pull: 'Tracciones',
  push_lower: 'Empujes de pierna',
  hinge: 'Peso muerto',
  squat: 'Sentadilla',
  isolation: 'Aislados',
};

/**
 * The exercise types where an accessory shows by default, for the right of its Perfil row
 * ("Tracciones", "Sentadilla y peso muerto"). Custom accessories ([]) show nothing.
 */
export function defaultPatternsLabel(patterns: readonly MovementPattern[]): string {
  const labels = patterns.map((p) => PLURAL_LABELS[p]);
  if (labels.length === 0) return '';
  const [first, ...rest] = labels;
  if (rest.length === 0) return first!;
  const tail = rest.map((l) => l.charAt(0).toLowerCase() + l.slice(1));
  return `${[first, ...tail.slice(0, -1)].join(', ')} y ${tail[tail.length - 1]}`;
}
