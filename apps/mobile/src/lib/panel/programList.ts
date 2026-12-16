import type { RoutineDetail } from '@gym/core';

import { calendarDaysAgo } from '../coach/students';

/** «4 días · 16 ejercicios», «1 día · 1 ejercicio», «Sin días todavía». */
export function programMeta(routine: Pick<RoutineDetail, 'days'>): string {
  const days = routine.days.length;
  if (days === 0) return 'Sin días todavía';
  const exercises = routine.days.reduce((n, d) => n + d.exercises.length, 0);
  return `${days} ${days === 1 ? 'día' : 'días'} · ${exercises} ${exercises === 1 ? 'ejercicio' : 'ejercicios'}`;
}

/** «editado hoy», «editado ayer», «editado hace 5 días», «editado hace 2 semanas». */
export function routineEdited(updatedAt: string, nowMs: number): string {
  const days = calendarDaysAgo(updatedAt, nowMs);
  if (days <= 0) return 'editado hoy';
  if (days === 1) return 'editado ayer';
  if (days < 14) return `editado hace ${days} días`;
  if (days < 60) return `editado hace ${Math.floor(days / 7)} semanas`;
  return `editado hace ${Math.floor(days / 30)} meses`;
}
