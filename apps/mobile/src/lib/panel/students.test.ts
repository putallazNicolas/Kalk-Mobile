import { describe, expect, it } from '@jest/globals';
import type { CoachStudent } from '@gym/core';

import {
  chipCounts,
  moveActive,
  programNames,
  studentStatus,
  visibleStudents,
  weekRangeLabel,
  weekStats,
} from './students';

const NOW = new Date(2026, 11, 16, 12).getTime(); // Wednesday 16 Dec 2026
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();

function s(name: string, over: Partial<CoachStudent> = {}): CoachStudent {
  return {
    userId: name,
    displayName: name,
    email: `${name}@mail.com`,
    linkId: `l-${name}`,
    linkedAt: ago(40),
    workoutsSince: 1,
    lastWorkoutAt: ago(1),
    programName: 'Fuerza',
    weeklyTarget: 4,
    ...over,
  };
}

const LIST = [
  s('Ana', { workoutsSince: 3, lastWorkoutAt: ago(0) }),
  s('Bruno', { workoutsSince: 0, lastWorkoutAt: ago(9) }),
  s('Carla', { workoutsSince: 0, lastWorkoutAt: ago(12), programName: 'Hipertrofia' }),
  s('Diego', { workoutsSince: 0, lastWorkoutAt: undefined, unseenWorkouts: 0 }),
  s('Eva', { workoutsSince: 2, lastWorkoutAt: ago(2), unseenWorkouts: 3 }),
  s('Fede', { workoutsSince: 1, lastWorkoutAt: ago(3), unseenWorkouts: 2 }),
];
const noProgram = s('Gala', { programName: undefined, weeklyTarget: undefined, workoutsSince: 1 });
const ALL = [...LIST, noProgram];
const Q = { chip: 'all', program: null, search: '' } as const;

describe('visibleStudents', () => {
  it('keeps the P4 order: fewest workouts first, then who trained longest ago', () => {
    expect(visibleStudents(ALL, Q, NOW).map((x) => x.displayName)).toEqual([
      'Diego',
      'Carla',
      'Bruno',
      'Fede',
      'Gala',
      'Eva',
      'Ana',
    ]);
  });

  it('filters by chip, program and search together', () => {
    const names = (q: Parameters<typeof visibleStudents>[1]) =>
      visibleStudents(ALL, q, NOW).map((x) => x.displayName);
    expect(names({ ...Q, chip: 'idle' })).toEqual(['Carla', 'Bruno']);
    expect(names({ ...Q, chip: 'new' })).toEqual(['Diego']);
    expect(names({ ...Q, chip: 'noProgram' })).toEqual(['Gala']);
    expect(names({ ...Q, program: 'Hipertrofia' })).toEqual(['Carla']);
    expect(names({ ...Q, chip: 'idle', program: 'Fuerza' })).toEqual(['Bruno']);
    expect(names({ ...Q, search: 'ÉV' })).toEqual(['Eva']);
    expect(names({ ...Q, search: 'zzz' })).toEqual([]);
  });

  it('counts each chip over everyone', () => {
    expect(chipCounts(ALL, NOW)).toEqual({ all: 7, idle: 2, new: 1, noProgram: 1 });
  });

  it('lists the programs once, sorted', () => {
    expect(programNames(ALL)).toEqual(['Fuerza', 'Hipertrofia']);
  });
});

describe('studentStatus', () => {
  it('idle beats new beats no program', () => {
    expect(studentStatus(LIST[1] as CoachStudent, NOW)).toEqual({ kind: 'idle', days: 9 });
    expect(studentStatus(LIST[3] as CoachStudent, NOW)).toEqual({ kind: 'new' });
    expect(studentStatus(noProgram, NOW)).toEqual({ kind: 'noProgram' });
    expect(studentStatus(LIST[0] as CoachStudent, NOW)).toBeNull();
  });
});

describe('weekStats', () => {
  it('counts who trained, who is idle (by first name) and the unseen workouts', () => {
    expect(weekStats(ALL, NOW)).toEqual({
      trained: 4,
      total: 7,
      idleCount: 2,
      idleNames: 'Carla y Bruno',
      unseen: 5,
    });
  });

  it('names one, two or many idle students', () => {
    const idle = (n: number) =>
      weekStats(
        Array.from({ length: n }, (_, i) =>
          s(`Alumno Uno${i}`, { workoutsSince: 0, lastWorkoutAt: ago(8 + i) }),
        ),
        NOW,
      ).idleNames;
    expect(idle(1)).toBe('Alumno');
    expect(idle(3)).toBe('Alumno, Alumno y 1 más');
  });

  it('treats a missing unseenWorkouts (an older API) as zero', () => {
    expect(weekStats([s('X')], NOW).unseen).toBe(0);
  });
});

describe('weekRangeLabel', () => {
  it('writes the Monday to Sunday range of the week', () => {
    expect(weekRangeLabel(new Date(NOW))).toBe('ESTA SEMANA · LUNES 14 AL DOMINGO 20');
  });

  it('adds the month when the week crosses two', () => {
    expect(weekRangeLabel(new Date(2026, 11, 30))).toBe(
      'ESTA SEMANA · LUNES 28 DE DICIEMBRE AL DOMINGO 3 DE ENERO',
    );
  });
});

describe('moveActive', () => {
  it('moves inside the list and never past its ends', () => {
    expect(moveActive(-1, 'ArrowDown', 3)).toBe(0);
    expect(moveActive(0, 'ArrowDown', 3)).toBe(1);
    expect(moveActive(2, 'ArrowDown', 3)).toBe(2);
    expect(moveActive(0, 'ArrowUp', 3)).toBe(0);
    expect(moveActive(-1, 'ArrowUp', 3)).toBe(0);
    expect(moveActive(1, 'Home', 3)).toBe(0);
    expect(moveActive(0, 'End', 3)).toBe(2);
    expect(moveActive(0, 'ArrowDown', 0)).toBe(-1);
  });
});
