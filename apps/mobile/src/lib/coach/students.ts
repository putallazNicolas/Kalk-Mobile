import type { CoachCache, CoachStudent, CoachStudentRoutine, ProgramDoc } from '@gym/core';

const DAY_MS = 86_400_000;
/** A student with no workout for this many days gets the «N días sin entrenar» tag (design/S12 P-4a). */
export const IDLE_DAYS = 7;
/** The search box shows up with more students than this (design/P4 «30 alumnos · buscador»). */
export const SEARCH_FROM = 10;

/** Monday 00:00 of the week of `now`, in the device's time zone, as an ISO instant. */
export function weekStartIso(now: Date): string {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start.toISOString();
}

/** Whole calendar days between `iso` and `now` (0 = today, 1 = yesterday), in the device's zone. */
export function calendarDaysAgo(iso: string, nowMs: number): number {
  const a = new Date(iso);
  const b = new Date(nowMs);
  const from = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime();
  const to = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime();
  return Math.max(0, Math.round((to - from) / DAY_MS));
}

/** «hoy», «ayer», «hace 4 días». */
export function lastWorkoutText(iso: string, nowMs: number): string {
  const days = calendarDaysAgo(iso, nowMs);
  if (days === 0) return 'hoy';
  if (days === 1) return 'ayer';
  return `hace ${days} días`;
}

/**
 * Who needs the coach's eyes first: the fewest workouts this week, then the one who trained
 * longest ago; someone who never trained goes before the rest of their tie. Name breaks the rest.
 */
export function sortStudents(students: readonly CoachStudent[]): CoachStudent[] {
  return [...students].sort((a, b) => {
    if (a.workoutsSince !== b.workoutsSince) return a.workoutsSince - b.workoutsSince;
    const la = a.lastWorkoutAt ? Date.parse(a.lastWorkoutAt) : -Infinity;
    const lb = b.lastWorkoutAt ? Date.parse(b.lastWorkoutAt) : -Infinity;
    if (la !== lb) return la < lb ? -1 : 1;
    return a.displayName.localeCompare(b.displayName, 'es');
  });
}

export type StudentTag = { kind: 'idle'; days: number } | { kind: 'new' } | null;

export function studentTag(student: CoachStudent, nowMs: number): StudentTag {
  if (!student.lastWorkoutAt) return { kind: 'new' };
  const days = calendarDaysAgo(student.lastWorkoutAt, nowMs);
  return days >= IDLE_DAYS ? { kind: 'idle', days } : null;
}

export function weekSummary(students: readonly CoachStudent[]): { trained: number; total: number } {
  return { trained: students.filter((s) => s.workoutsSince > 0).length, total: students.length };
}

export function normalizeSearch(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

export function filterStudents(
  students: readonly CoachStudent[],
  query: string,
): readonly CoachStudent[] {
  const q = normalizeSearch(query);
  if (!q) return students;
  return students.filter((s) => normalizeSearch(s.displayName).includes(q));
}

/** «aceptó el lunes» within the last week, «aceptó el 12 de oct» before. */
export function acceptedText(iso: string, nowMs: number): string {
  const d = new Date(iso);
  if (calendarDaysAgo(iso, nowMs) < 7) {
    const weekday = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
    return `aceptó el ${weekday[d.getDay()] ?? ''}`;
  }
  const month = [
    'ene',
    'feb',
    'mar',
    'abr',
    'may',
    'jun',
    'jul',
    'ago',
    'sep',
    'oct',
    'nov',
    'dic',
  ];
  return `aceptó el ${d.getDate()} de ${month[d.getMonth()] ?? ''}`;
}

/** Days of the week the program asks for: the busiest week (programs keep the same days per week). */
export function weeklyTarget(program: ProgramDoc): number {
  return program.weeks.reduce((max, w) => Math.max(max, w.days.length), 0);
}

export interface ProgramFacts {
  name: string;
  /** Workouts the program asks for in a week (0 when the program has no days). */
  target: number;
  weekCount: number;
  routine: CoachStudentRoutine;
}

/** The program this coach put in front of the student: their active routine that is the coach's. */
export function activeProgram(routines: readonly CoachStudentRoutine[]): ProgramFacts | null {
  const routine = routines.find((r) => r.isActive && !r.archived && r.origin === 'mine');
  if (!routine) return null;
  return {
    name: routine.program.name,
    target: weeklyTarget(routine.program),
    weekCount: routine.program.weeks.length,
    routine,
  };
}

/** «Semana 3 de 6» from the assignment's start week and how long ago it was made (min 1, max the program). */
export function programWeek(
  startWeek: number,
  assignedAt: string,
  weekCount: number,
  nowMs: number,
): number {
  const elapsed = Math.max(0, Math.floor((nowMs - Date.parse(assignedAt)) / (7 * DAY_MS)));
  return Math.min(Math.max(1, weekCount), Math.max(1, startWeek) + elapsed);
}

const WEEKDAY_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MONTH_SHORT = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

/** The right-hand date of a workout row: «Hoy», «Ayer», «Jue» within a week, «12 oct» before. */
export function workoutDayLabel(iso: string, nowMs: number): string {
  const days = calendarDaysAgo(iso, nowMs);
  const d = new Date(iso);
  if (days === 0) return 'Hoy';
  if (days === 1) return 'Ayer';
  if (days < 7) return WEEKDAY_SHORT[d.getDay()] ?? '';
  return `${d.getDate()} ${MONTH_SHORT[d.getMonth()] ?? ''}`;
}

/** Consecutive weeks (Monday to Sunday) with a workout, counting back from this one (or last, if empty). */
export function weekStreak(workoutDates: readonly string[], nowMs: number): number {
  const weeks = new Set(workoutDates.map((iso) => weekStartIso(new Date(iso))));
  let cursor = new Date(weekStartIso(new Date(nowMs)));
  if (!weeks.has(cursor.toISOString())) cursor.setDate(cursor.getDate() - 7);
  let n = 0;
  while (weeks.has(cursor.toISOString())) {
    n += 1;
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - 7);
  }
  return n;
}

/** After a cut: nothing of that student stays in the coach's memory (nor the list they were in). */
export function forgetStudent(cache: CoachCache, studentId: string): void {
  for (const kind of [
    'routines',
    'exercises',
    'records',
    'assignments',
    'workouts',
    'workout',
    'progress',
  ])
    cache.invalidate(`${kind}:${studentId}`);
  cache.invalidate('students:');
}
