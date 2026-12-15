import type { CoachStudentRecord } from '@gym/core';

import { PANEL_WIDE_WIDTH } from './mode';

/** Three columns from 1280, two (with tabs) between 1024 and 1279 (design/W3). */
export const profileColumns = (width: number): 'three' | 'two' =>
  width >= PANEL_WIDE_WIDTH ? 'three' : 'two';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** «2 dic» from an ISO date (local time). */
export function shortDay(iso: string): string {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()] ?? ''}`;
}

/** «4 días · asignada el 2 dic»; without a date «4 días»; V3 programs are one week that repeats. */
export function programLine(days: number, assignedAt?: string): string {
  const count = `${days} ${days === 1 ? 'día' : 'días'}`;
  return assignedAt ? `${count} · asignada el ${shortDay(assignedAt)}` : count;
}

/** The workout one ↑ / ↓ away in the list; stays where it is at the edges, picks the first if none. */
export function neighbourWorkout(
  ids: readonly string[],
  current: string | null,
  key: 'up' | 'down',
): string | null {
  if (ids.length === 0) return null;
  const at = current === null ? -1 : ids.indexOf(current);
  if (at < 0) return ids[0] ?? null;
  const next = Math.min(ids.length - 1, Math.max(0, at + (key === 'down' ? 1 : -1)));
  return ids[next] ?? null;
}

/** The exercise with the heaviest recorded weight (the strip's second number). */
export function topRecord(
  records: readonly CoachStudentRecord[],
): { exerciseId: string; kg: number } | null {
  let best: { exerciseId: string; kg: number } | null = null;
  for (const r of records) {
    if (r.maxWeightKg && (!best || r.maxWeightKg.value > best.kg)) {
      best = { exerciseId: r.exerciseId, kg: r.maxWeightKg.value };
    }
  }
  return best;
}

/** Ctrl or ⌘ + Enter, as the browser reports a key press. */
export function isSendShortcut(e: { key?: string; ctrlKey?: boolean; metaKey?: boolean }): boolean {
  return e.key === 'Enter' && (e.ctrlKey === true || e.metaKey === true);
}
