import type { ID, PlannedExercise, PlannedExercisePatch, RoutineDayDetail } from '@gym/core';
import {
  DURATION_STEP_SECONDS,
  MAX_PLANNED_SETS,
  PLANNED_DURATION_MAX_SECONDS,
  PLANNED_DURATION_MIN_SECONDS,
  normalizeReps,
} from '@gym/core';

import { formatMinSec } from '../planFormat';
import { inputToKg, weightToInput } from '../format';

/** The editable columns of the grid (W-4a). Timed exercises show `duration` where others show `reps`. */
export type CellField = 'sets' | 'reps' | 'duration' | 'kg';

export interface Cell {
  dayId: ID;
  plannedId: ID;
  field: CellField;
}

export const cellKey = (c: Cell): string => `${c.plannedId}:${c.field}`;
export const sameCell = (a: Cell | null | undefined, b: Cell | null | undefined): boolean =>
  !!a && !!b && cellKey(a) === cellKey(b);

export const MAX_WEIGHT_KG = 1000;
export const MAX_REPS_LENGTH = 12;

export const isTimed = (e: Pick<PlannedExercise, 'plannedSets'>): boolean =>
  e.plannedSets[0]?.durationSeconds !== undefined;

/** The fields of one exercise, in Tab order. */
export function fieldsOf(e: Pick<PlannedExercise, 'plannedSets'>): CellField[] {
  return ['sets', isTimed(e) ? 'duration' : 'reps', 'kg'];
}

/** Every cell of the routine in Tab order: day by day, exercise by exercise, sets → reps → kg. */
export function listCells(days: readonly RoutineDayDetail[]): Cell[] {
  return days.flatMap((d) =>
    d.exercises.flatMap((e) =>
      fieldsOf(e).map((field) => ({ dayId: d.id, plannedId: e.id, field })),
    ),
  );
}

export type Move = 'next' | 'prev' | 'down' | 'up';

/**
 * Where the cursor goes. Tab / Shift+Tab: next / previous cell in `listCells` order. Enter / Shift+Enter:
 * the same column in the next / previous exercise of the day; past the last one it continues in the
 * first exercise of the next day (and back). null = the edge of the grid: the cursor stays.
 */
export function moveCell(days: readonly RoutineDayDetail[], from: Cell, move: Move): Cell | null {
  const cells = listCells(days);
  const at = cells.findIndex((c) => sameCell(c, from));
  if (at < 0) return null;
  if (move === 'next') return cells[at + 1] ?? null;
  if (move === 'prev') return cells[at - 1] ?? null;
  const step = move === 'down' ? 1 : -1;
  // Same column family: reps and duration are the same column for the user.
  const family = (f: CellField) => (f === 'duration' ? 'reps' : f);
  const column = family(from.field);
  const rows = days.flatMap((d) => d.exercises.map((e) => ({ dayId: d.id, e })));
  const row = rows.findIndex((r) => r.e.id === from.plannedId);
  const target = rows[row + step];
  if (!target) return null;
  const field = fieldsOf(target.e).find((f) => family(f) === column);
  return field ? { dayId: target.dayId, plannedId: target.e.id, field } : null;
}

export interface CellText {
  text: string;
  /** The sets of the exercise differ in this value; editing overwrites all of them. */
  mixed: boolean;
}

/** What the cell shows and what its input starts with. */
export function cellText(e: PlannedExercise, field: CellField): CellText {
  const sets = e.plannedSets;
  if (field === 'sets') return { text: String(sets.length), mixed: false };
  const values = sets.map((s) =>
    field === 'reps'
      ? s.reps
      : field === 'duration'
        ? String(s.durationSeconds ?? '')
        : weightToInput(s.weightKg, 'kg'),
  );
  const mixed = values.some((v) => v !== values[0]);
  const show = (v: string) => (field === 'duration' && v !== '' ? formatMinSec(Number(v)) : v);
  return { text: mixed ? values.map(show).join(' · ') : show(values[0] ?? ''), mixed };
}

export type CellParse = { ok: true; patch: PlannedExercisePatch } | { ok: false; error: string };

/** "90", "1:30" or "90 s" → seconds, or null. */
function parseSeconds(text: string): number | null {
  const t = text.trim().toLowerCase().replace(/\s*s$/, '');
  const clock = /^(\d+):([0-5]?\d)$/.exec(t);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  return /^\d+$/.test(t) ? Number(t) : null;
}

/** Validates what was typed in a cell like the phone does and returns the patch that applies it. */
export function parseCell(e: PlannedExercise, field: CellField, text: string): CellParse {
  const sets = e.plannedSets;
  if (field === 'sets') {
    const n = /^\d+$/.test(text.trim()) ? Number(text.trim()) : NaN;
    if (!(n >= 1 && n <= MAX_PLANNED_SETS)) {
      return { ok: false, error: `Entre 1 y ${MAX_PLANNED_SETS} series.` };
    }
    const last = sets[sets.length - 1];
    if (!last) return { ok: false, error: 'El ejercicio no tiene series.' };
    const next = Array.from({ length: n }, (_, i) => ({ ...(sets[i] ?? last) }));
    return { ok: true, patch: { plannedSets: next } };
  }
  if (field === 'reps') {
    const reps = normalizeReps(text);
    if (reps === '') return { ok: false, error: 'Escribí las reps, por ejemplo 10 u 8-10.' };
    if (reps.length > MAX_REPS_LENGTH) return { ok: false, error: 'Son demasiadas letras.' };
    return {
      ok: true,
      patch: { repsMode: 'same', plannedSets: sets.map((s) => ({ ...s, reps })) },
    };
  }
  if (field === 'duration') {
    const seconds = parseSeconds(text);
    if (
      seconds === null ||
      seconds < PLANNED_DURATION_MIN_SECONDS ||
      seconds > PLANNED_DURATION_MAX_SECONDS
    ) {
      return {
        ok: false,
        error: `Entre ${PLANNED_DURATION_MIN_SECONDS} s y ${formatMinSec(PLANNED_DURATION_MAX_SECONDS)}, por ejemplo 45 o 1:30.`,
      };
    }
    const durationSeconds = Math.round(seconds / DURATION_STEP_SECONDS) * DURATION_STEP_SECONDS;
    return { ok: true, patch: { plannedSets: sets.map((s) => ({ ...s, durationSeconds })) } };
  }
  // kg: empty clears the planned load.
  if (text.trim() === '') {
    return {
      ok: true,
      patch: {
        plannedSets: sets.map((s) => {
          const { weightKg: _drop, ...rest } = s;
          return rest;
        }),
      },
    };
  }
  const kg = inputToKg(text, 'kg');
  if (kg === undefined || kg > MAX_WEIGHT_KG) {
    return { ok: false, error: 'Poné un número, por ejemplo 82,5.' };
  }
  return { ok: true, patch: { plannedSets: sets.map((s) => ({ ...s, weightKg: kg })) } };
}
