import type { ID, PlannedExercise, ProgramDoc, RoutineDayDetail } from '@gym/core';

import { fieldsOf, parseCell, type CellField } from './cells';

/**
 * Asignar of the panel (design/S13 «AssignDialog»): what the coach changes for each student against
 * the program. Pure logic; the dialog draws it. A student's adjustment is, per planned exercise, its
 * own sets (series, reps and kg); an exercise that is not in the map is «igual al programa».
 */
export type ExerciseOverride = Pick<PlannedExercise, 'repsMode' | 'plannedSets'>;
/** studentId → plannedExerciseId → the student's own sets. */
export type Overrides = Readonly<Record<ID, Readonly<Record<ID, ExerciseOverride>>>>;

/** The three columns a student has in the table; timed exercises show their duration under «Reps». */
export type ColumnKey = 'sets' | 'reps' | 'kg';
export const COLUMNS: readonly ColumnKey[] = ['sets', 'reps', 'kg'];
export const COLUMN_LABEL: Record<ColumnKey, string> = { sets: 'Ser.', reps: 'Reps', kg: 'Kg' };

export interface AssignCell {
  studentId: ID;
  plannedId: ID;
  column: ColumnKey;
}

export const cellId = (c: AssignCell): string => `${c.studentId}:${c.plannedId}:${c.column}`;
export const sameAssignCell = (a: AssignCell | null, b: AssignCell | null): boolean =>
  !!a && !!b && cellId(a) === cellId(b);

/** The exercise as one student gets it. */
export function effective(base: PlannedExercise, override?: ExerciseOverride): PlannedExercise {
  return override ? { ...base, ...override } : base;
}

/** The field of the grid (`cells.ts`) a column is for this exercise: reps becomes duration when timed. */
export function fieldFor(e: PlannedExercise, column: ColumnKey): CellField {
  return fieldsOf(e).find((f) => (f === 'duration' ? 'reps' : f) === column) ?? column;
}

const sameSets = (a: PlannedExercise['plannedSets'], b: PlannedExercise['plannedSets']) =>
  JSON.stringify(a) === JSON.stringify(b);

const without = (map: Readonly<Record<ID, ExerciseOverride>>, plannedId: ID) => {
  const { [plannedId]: _gone, ...rest } = map;
  return rest;
};

/** Sets or clears (back to the program's own) one student's exercise. */
function put(
  overrides: Overrides,
  studentId: ID,
  base: PlannedExercise,
  next: ExerciseOverride,
): Overrides {
  const mine = overrides[studentId] ?? {};
  const same = sameSets(next.plannedSets, base.plannedSets) && next.repsMode === base.repsMode;
  const updated = same ? without(mine, base.id) : { ...mine, [base.id]: next };
  const { [studentId]: _old, ...others } = overrides;
  return Object.keys(updated).length === 0 ? others : { ...others, [studentId]: updated };
}

export type EditResult = { ok: true; overrides: Overrides } | { ok: false; error: string };

/** Types `text` in a cell with the same rules as the builder (`parseCell`). */
export function editCell(
  overrides: Overrides,
  cell: AssignCell,
  base: PlannedExercise,
  text: string,
): EditResult {
  const current = effective(base, overrides[cell.studentId]?.[base.id]);
  const parsed = parseCell(current, fieldFor(base, cell.column), text);
  if (!parsed.ok) return parsed;
  const next: ExerciseOverride = {
    repsMode: parsed.patch.repsMode ?? current.repsMode,
    plannedSets: parsed.patch.plannedSets ?? current.plannedSets,
  };
  return { ok: true, overrides: put(overrides, cell.studentId, base, next) };
}

/** «-10%», «+5 %», «−10%»: the percentage a header accepts, or null. */
export function parsePercent(text: string): number | null {
  const m = /^\s*([-+−]?)\s*(\d{1,3}(?:[.,]\d+)?)\s*%\s*$/.exec(text);
  if (!m) return null;
  const value = Number(String(m[2]).replace(',', '.'));
  return m[1] === '-' || m[1] === '−' ? -value : value;
}

/** Plates come in halves: a percentage lands on the nearest 0,5 kg. */
export const roundKg = (kg: number): number => Math.round(kg * 2) / 2;

/**
 * Changes the weight of every exercise that has one by `percent` for one student, from the program's
 * own weights (so «-10%» twice is not -19%). Exercises without a planned weight are left alone.
 */
export function applyPercent(
  overrides: Overrides,
  studentId: ID,
  days: readonly RoutineDayDetail[],
  percent: number,
): Overrides {
  let next = overrides;
  for (const e of days.flatMap((d) => d.exercises)) {
    if (!e.plannedSets.some((s) => s.weightKg !== undefined)) continue;
    const plannedSets = e.plannedSets.map((s) =>
      s.weightKg === undefined
        ? s
        : { ...s, weightKg: Math.max(0, roundKg(s.weightKg * (1 + percent / 100))) },
    );
    next = put(next, studentId, e, { repsMode: e.repsMode, plannedSets });
  }
  return next;
}

/** How many exercises differ for a student. */
export const changesOf = (overrides: Overrides, studentId: ID): number =>
  Object.keys(overrides[studentId] ?? {}).length;

/** The program with one student's own sets in place. */
export function programFor(
  program: ProgramDoc,
  mine: Readonly<Record<ID, ExerciseOverride>> | undefined,
): ProgramDoc {
  if (!mine || Object.keys(mine).length === 0) return program;
  return {
    ...program,
    weeks: program.weeks.map((w) => ({
      ...w,
      days: w.days.map((d) => ({
        ...d,
        exercises: d.exercises.map((x) => {
          const o = mine[x.id];
          return o ? { ...x, repsMode: o.repsMode, plannedSets: o.plannedSets } : x;
        }),
      })),
    })),
  };
}

/** One call per distinct content: the students without changes share one. */
export function groupPrograms<T extends { userId: ID }>(
  students: readonly T[],
  program: ProgramDoc,
  overrides: Overrides,
): { students: T[]; doc: ProgramDoc }[] {
  const groups = new Map<string, { students: T[]; doc: ProgramDoc }>();
  for (const s of students) {
    const doc = programFor(program, overrides[s.userId]);
    const key = JSON.stringify(doc);
    const group = groups.get(key) ?? { students: [], doc };
    group.students.push(s);
    groups.set(key, group);
  }
  return [...groups.values()];
}

export type AssignMove = 'next' | 'prev' | 'down' | 'up';

/**
 * Where the cursor goes in the table (a row per exercise; Ser. / Reps / Kg for each student). Tab /
 * Shift+Tab: the next / previous cell on the row, wrapping to the next / previous row. Enter /
 * Shift+Enter: the same cell one exercise down / up. null = the edge: the cursor stays.
 */
export function moveAssignCell(
  rows: readonly PlannedExercise[],
  studentIds: readonly ID[],
  from: AssignCell,
  move: AssignMove,
): AssignCell | null {
  const row = rows.findIndex((r) => r.id === from.plannedId);
  const col = studentIds.indexOf(from.studentId) * COLUMNS.length + COLUMNS.indexOf(from.column);
  if (row < 0 || col < 0) return null;
  const width = studentIds.length * COLUMNS.length;
  let r = row;
  let c = col;
  if (move === 'down') r += 1;
  else if (move === 'up') r -= 1;
  else {
    c += move === 'next' ? 1 : -1;
    if (c >= width) {
      c = 0;
      r += 1;
    }
    if (c < 0) {
      c = width - 1;
      r -= 1;
    }
  }
  const target = rows[r];
  const studentId = studentIds[Math.floor(c / COLUMNS.length)];
  const column = COLUMNS[c % COLUMNS.length];
  return target && studentId !== undefined && column
    ? { studentId, plannedId: target.id, column }
    : null;
}
