import type { CoachStudent } from '@gym/core';

import { calendarDaysAgo, filterStudents, sortStudents, studentTag } from '../coach/students';

/** Quick filters of the student table (design/W2): hueso = active. */
export type StudentChip = 'all' | 'idle' | 'new' | 'noProgram';

export const CHIP_LABEL: Record<StudentChip, string> = {
  all: 'Todos',
  idle: 'Sin entrenar 7+ días',
  new: 'Nuevos',
  noProgram: 'Sin programa',
};
export const CHIPS: readonly StudentChip[] = ['all', 'idle', 'new', 'noProgram'];

export function matchesChip(student: CoachStudent, chip: StudentChip, nowMs: number): boolean {
  switch (chip) {
    case 'all':
      return true;
    case 'idle':
      return studentTag(student, nowMs)?.kind === 'idle';
    case 'new':
      return !student.lastWorkoutAt;
    case 'noProgram':
      return !student.programName;
  }
}

export function chipCounts(
  students: readonly CoachStudent[],
  nowMs: number,
): Record<StudentChip, number> {
  const count = (chip: StudentChip) => students.filter((s) => matchesChip(s, chip, nowMs)).length;
  return {
    all: students.length,
    idle: count('idle'),
    new: count('new'),
    noProgram: count('noProgram'),
  };
}

/** Distinct program names of the students, sorted (the «Programa: …» filter). */
export function programNames(students: readonly CoachStudent[]): string[] {
  const names = new Set<string>();
  for (const s of students) if (s.programName) names.add(s.programName);
  return [...names].sort((a, b) => a.localeCompare(b, 'es'));
}

export interface StudentQuery {
  chip: StudentChip;
  /** `null` = every program. */
  program: string | null;
  search: string;
}

/** What the table shows: P4 order (fewest workouts first), then the chip, program and search. */
export function visibleStudents(
  students: readonly CoachStudent[],
  query: StudentQuery,
  nowMs: number,
): CoachStudent[] {
  const byChip = sortStudents(students).filter((s) => matchesChip(s, query.chip, nowMs));
  const byProgram =
    query.program === null ? byChip : byChip.filter((s) => s.programName === query.program);
  return [...filterStudents(byProgram, query.search)];
}

/** The state of a row's «Estado» cell: idle beats new beats no program. */
export type StudentStatus =
  { kind: 'idle'; days: number } | { kind: 'new' } | { kind: 'noProgram' } | null;

export function studentStatus(student: CoachStudent, nowMs: number): StudentStatus {
  const tag = studentTag(student, nowMs);
  if (tag?.kind === 'idle') return tag;
  if (!student.lastWorkoutAt) return { kind: 'new' };
  if (!student.programName) return { kind: 'noProgram' };
  return null;
}

/** Whether the last workout is from today or yesterday (shown in full white, as in the design). */
export function isRecent(student: CoachStudent, nowMs: number): boolean {
  return !!student.lastWorkoutAt && calendarDaysAgo(student.lastWorkoutAt, nowMs) <= 1;
}

const WEEKDAY = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTH = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** «ESTA SEMANA · LUNES 14 AL DOMINGO 20» (the month appears only when the week crosses two). */
export function weekRangeLabel(now: Date): string {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  const day = (d: Date, withMonth: boolean) =>
    `${WEEKDAY[d.getDay()]} ${d.getDate()}${withMonth ? ` de ${MONTH[d.getMonth()]}` : ''}`;
  const crosses = start.getMonth() !== end.getMonth();
  return `ESTA SEMANA · ${day(start, crosses)} AL ${day(end, crosses)}`.toUpperCase();
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

export interface WeekStatsData {
  trained: number;
  total: number;
  idleCount: number;
  /** «Lautaro y Nicolás», «Lautaro, Nicolás y 2 más». */
  idleNames: string;
  unseen: number;
}

export function weekStats(students: readonly CoachStudent[], nowMs: number): WeekStatsData {
  const idle = sortStudents(students).filter((s) => studentTag(s, nowMs)?.kind === 'idle');
  const names = idle.map((s) => firstName(s.displayName));
  let idleNames = '';
  if (names.length === 1) idleNames = names[0] ?? '';
  else if (names.length === 2) idleNames = `${names[0]} y ${names[1]}`;
  else if (names.length > 2) idleNames = `${names[0]}, ${names[1]} y ${names.length - 2} más`;
  return {
    trained: students.filter((s) => s.workoutsSince > 0).length,
    total: students.length,
    idleCount: idle.length,
    idleNames,
    unseen: students.reduce((sum, s) => sum + (s.unseenWorkouts ?? 0), 0),
  };
}

export type TableKey = 'ArrowDown' | 'ArrowUp' | 'Home' | 'End';

/** Row highlighted after a key: -1 = none yet; stays inside the list. */
export function moveActive(active: number, key: TableKey, length: number): number {
  if (length === 0) return -1;
  if (key === 'Home') return 0;
  if (key === 'End') return length - 1;
  if (key === 'ArrowDown') return Math.min(length - 1, active + 1);
  return Math.max(0, active < 0 ? 0 : active - 1);
}
