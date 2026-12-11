import type { BackupRepo, DataSnapshot } from '../contracts';
import type { SqliteContext } from './context';
import { inTransaction } from './driver';
import { completeWeeks, type WeeksSnapshot } from '../weeks';
import { readSettings, writeSettings } from './settings';
import {
  ACCESSORIES,
  EXERCISES,
  EXERCISE_ACCESSORIES,
  PLANNED_EXERCISES,
  PLANNED_GROUPS,
  ROUTINES,
  ROUTINE_DAYS,
  ROUTINE_WEEKS,
  WORKOUTS,
  WORKOUT_COMMENTS,
  WORKOUT_EXERCISES,
  WORKOUT_GROUPS,
  WORKOUT_SETS,
  WORKOUT_SET_ACCESSORIES,
  insertRow,
  selectAll,
  type TableSpec,
} from './tables';

/** Parents before children (insert order); reversed for deletes. */
const INSERT_ORDER = [
  ['exercises', EXERCISES],
  ['accessories', ACCESSORIES],
  ['routines', ROUTINES],
  ['routineWeeks', ROUTINE_WEEKS],
  ['routineDays', ROUTINE_DAYS],
  ['plannedExercises', PLANNED_EXERCISES],
  ['plannedGroups', PLANNED_GROUPS],
  ['workouts', WORKOUTS],
  ['workoutGroups', WORKOUT_GROUPS],
  ['workoutExercises', WORKOUT_EXERCISES],
  ['workoutSets', WORKOUT_SETS],
  ['workoutSetAccessories', WORKOUT_SET_ACCESSORIES],
  ['exerciseAccessories', EXERCISE_ACCESSORIES],
  ['workoutComments', WORKOUT_COMMENTS],
] as const;

export function createBackupRepo({ db }: SqliteContext): BackupRepo {
  return {
    async snapshot() {
      const snapshot: Record<string, unknown> = {};
      for (const [key, spec] of INSERT_ORDER) {
        snapshot[key] = await selectAll(db, spec as TableSpec<object>);
      }
      snapshot.settings = await readSettings(db);
      return snapshot as unknown as DataSnapshot;
    },

    async restore(raw) {
      const snapshot: WeeksSnapshot = { ...raw, ...completeWeeks(raw) };
      await inTransaction(db, async () => {
        for (const [, spec] of [...INSERT_ORDER].reverse()) {
          await db.run(`DELETE FROM ${spec.table}`);
        }
        await db.run('DELETE FROM settings');
        for (const [key, spec] of INSERT_ORDER) {
          for (const row of (snapshot[key] ?? []) as object[]) {
            await insertRow(db, spec as TableSpec<object>, row);
          }
        }
        await writeSettings(db, snapshot.settings);
      });
    },
  };
}
