import { describe, expect, it } from '@jest/globals';
import type { CoachStudent } from '@gym/core';

import {
  acceptedText,
  filterStudents,
  lastWorkoutText,
  sortStudents,
  studentTag,
  weekStartIso,
  weekStreak,
  workoutDayLabel,
} from './students';

const NOW = new Date(2026, 11, 11, 15, 0).getTime(); // Friday 11 Dec 2026
const DAY = 86_400_000;
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();
const s = (name: string, workoutsSince: number, last?: string): CoachStudent => ({
  userId: name,
  displayName: name,
  email: '',
  linkId: name,
  linkedAt: ago(30),
  workoutsSince,
  ...(last ? { lastWorkoutAt: last } : {}),
});

describe('students helpers', () => {
  it('starts the week on Monday at local midnight', () => {
    expect(new Date(weekStartIso(new Date(NOW))).getDay()).toBe(1);
    expect(new Date(weekStartIso(new Date(NOW))).getHours()).toBe(0);
  });

  it('orders fewest workouts first, then the oldest last workout, never-trained first of a tie', () => {
    const sorted = sortStudents([
      s('Zoe', 2, ago(0)),
      s('Ana', 0, ago(2)),
      s('Beto', 0, ago(9)),
      s('Carla', 0),
    ]);
    expect(sorted.map((x) => x.displayName)).toEqual(['Carla', 'Beto', 'Ana', 'Zoe']);
  });

  it('tags 7 or more days idle, never-trained as new, and nothing before that', () => {
    expect(studentTag(s('a', 0, ago(6)), NOW)).toBeNull();
    expect(studentTag(s('a', 0, ago(7)), NOW)).toEqual({ kind: 'idle', days: 7 });
    expect(studentTag(s('a', 0), NOW)).toEqual({ kind: 'new' });
  });

  it('words the last workout and the day of a workout row', () => {
    expect(lastWorkoutText(ago(0), NOW)).toBe('hoy');
    expect(lastWorkoutText(ago(1), NOW)).toBe('ayer');
    expect(lastWorkoutText(ago(4), NOW)).toBe('hace 4 días');
    expect(workoutDayLabel(ago(0), NOW)).toBe('Hoy');
    expect(workoutDayLabel(ago(2), NOW)).toBe('Mié');
    expect(workoutDayLabel(ago(20), NOW)).toBe('21 nov');
    expect(acceptedText(ago(4), NOW)).toBe('aceptó el lunes');
    expect(acceptedText(ago(20), NOW)).toBe('aceptó el 21 de nov');
  });

  it('searches without accents or case', () => {
    const list = [s('Rocío Paz', 0), s('Camila', 0)];
    expect(filterStudents(list, '  ROCIO').map((x) => x.displayName)).toEqual(['Rocío Paz']);
    expect(filterStudents(list, '')).toHaveLength(2);
  });

  it('counts the streak of weeks with a workout, letting this week be still empty', () => {
    expect(weekStreak([ago(0), ago(7), ago(14)], NOW)).toBe(3);
    expect(weekStreak([ago(7), ago(14)], NOW)).toBe(2);
    expect(weekStreak([ago(0), ago(14)], NOW)).toBe(1);
    expect(weekStreak([], NOW)).toBe(0);
  });
});
