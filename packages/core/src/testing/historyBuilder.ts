import { seedAccessoryId, seedExerciseId } from '../seed';
import type { ID } from '../contracts';
import type { Client } from './syncHarness';

/** Test-only: a long history written like the app would, to exercise bootstrap and digests. */

export const CHALK = seedAccessoryId('chalk');
export const SQUAT = seedExerciseId('squat');
export const DEADLIFT = seedExerciseId('deadlift');
export const TOTAL = 200;
const day = (i: number) => new Date(Date.UTC(2025, 0, 1) + i * 2 * 86_400_000).toISOString();

export interface ExerciseIds {
  curl: ID;
  plank: ID;
}

/** A finished workout with its sets completed, written like the app would. */
export async function logWorkout(
  c: Client,
  i: number,
  options: {
    tracked?: boolean;
    exercises: {
      exerciseId: ID;
      sets: { weightKg?: number; reps?: number; durationSeconds?: number; chalk?: boolean }[];
      note?: string;
    }[];
  },
): Promise<ID> {
  const timed = (s: { durationSeconds?: number }) => s.durationSeconds !== undefined;
  const workout = await c.repos.workouts.create({
    kind: 'free',
    name: `Entreno ${i}`,
    startedAt: day(i),
    ...(options.tracked ? { accessoriesTracked: true } : {}),
    exercises: options.exercises.map((e) => ({
      exerciseId: e.exerciseId,
      plannedSets: e.sets.length,
      plannedReps: e.sets.some(timed) ? '' : '5',
      plannedSetReps: e.sets.map(() => (e.sets.some(timed) ? '' : '5')),
      ...(e.sets.some(timed)
        ? { plannedSetDurations: e.sets.map((s) => s.durationSeconds ?? 30) }
        : {}),
      sets: e.sets.map((s) => (options.tracked && s.chalk ? { accessoryIds: [CHALK] } : {})),
    })),
  });
  const detail = (await c.repos.workouts.getById(workout.id))!;
  for (const [k, we] of detail.exercises.entries()) {
    const spec = options.exercises[k]!;
    if (spec.note) await c.repos.workouts.updateWorkoutExercise(we.id, { note: spec.note });
    for (const [j, set] of we.sets.entries()) {
      const values = { ...spec.sets[j]! };
      delete values.chalk;
      await c.repos.workouts.updateSet(set.id, {
        ...values,
        completed: true,
        completedAt: day(i),
      });
    }
  }
  await c.repos.workouts.update(workout.id, {
    finishedAt: new Date(Date.parse(day(i)) + 3_600_000).toISOString(),
  });
  return workout.id;
}

/**
 * 200 workouts. Squat in all; curl only in the first 30 (note on the last); deadlift in the first
 * 30 and in the newest two (a record against digests, and a "con magnesio" combination record);
 * plank in the first 30 and the newest two (a time record against digests).
 */
export async function fillAccount(a: Client, ex: ExerciseIds): Promise<ID[]> {
  const ids: ID[] = [];
  for (let i = 0; i < TOTAL; i++) {
    const tracked = i % 2 === 0;
    const exercises: Parameters<typeof logWorkout>[2]['exercises'] = [
      {
        exerciseId: SQUAT,
        sets: [
          { weightKg: 60 + (i % 40), reps: 5, chalk: true },
          { weightKg: 60 + (i % 40), reps: 5 },
          { weightKg: 50, reps: 3 },
        ],
      },
    ];
    if (i < 30) {
      exercises.push(
        {
          exerciseId: ex.curl,
          sets: [
            { weightKg: 20 + i, reps: 10 },
            { weightKg: 20 + i, reps: 8 },
          ],
          ...(i === 29 ? { note: 'sin dolor' } : {}),
        },
        {
          exerciseId: DEADLIFT,
          sets: [
            { weightKg: 60 + i, reps: 5, chalk: true },
            { weightKg: 100 + i, reps: 5 },
          ],
        },
        { exerciseId: ex.plank, sets: [{ durationSeconds: 40 + i }] },
      );
    }
    if (i === TOTAL - 2) {
      exercises.push({
        exerciseId: DEADLIFT,
        sets: [
          { weightKg: 95, reps: 5, chalk: true }, // beats the chalk sets, not the absolute record
          { weightKg: 110, reps: 5 },
        ],
      });
    }
    if (i === TOTAL - 1) {
      exercises.push(
        { exerciseId: DEADLIFT, sets: [{ weightKg: 140, reps: 5 }] }, // absolute record
        { exerciseId: ex.plank, sets: [{ durationSeconds: 90 }] }, // time record
      );
    }
    if (i === TOTAL - 3) {
      exercises.push({ exerciseId: ex.plank, sets: [{ durationSeconds: 60 }] }); // no record
    }
    ids.push(await logWorkout(a, i, { tracked, exercises }));
  }
  return ids;
}
