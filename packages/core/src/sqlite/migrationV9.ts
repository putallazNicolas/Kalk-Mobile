import type { SqlDriver } from './driver';
import type { MigrationStep } from './migrations';

/**
 * v9 (V2 stage 3, docs/V2-PLAN.md §9): the empty phone downloads only the latest workouts.
 *
 * - `workouts.onlyInAccount`: local mark (never in a payload or an export) of a workout the phone
 *   keeps as a "workout" row plus its digest; its exercises and sets are in the account.
 * - `workout_digests`: the "resumen liviano" of those workouts (JSON of a WorkoutDigest).
 * - `sync_state`: where an interrupted bootstrap resumes (cursor, the `since` it fixed and how many
 *   workouts it has received of how many).
 * - `sync_state` also keeps the marks of the account flow, local to the phone: `pendingAccountGate`,
 *   `welcomeSeen` and `merged` (design/S11 A1, A4, A7), and the login-time numbers that let the
 *   first sync resume after the app closes (`firstUploadTotal`, `loginPhoneWorkouts`,
 *   `loginAccountWorkouts`).
 * - The free-workout counter now counts STARTED workouts since V2: a phone without an account
 *   starts again from 0 (the 3 free workouts are counted from here on).
 */
async function resetGuestCounter(db: SqlDriver): Promise<void> {
  await db.run(
    `UPDATE sync_state SET "workoutsWithoutAccount" = 0 WHERE "id" = 1 AND "accountId" = ''`,
  );
}

export const MIGRATION_V9_STEPS: MigrationStep[] = [
  `ALTER TABLE workouts ADD COLUMN "onlyInAccount" INTEGER`,
  `CREATE TABLE workout_digests (
    "workoutId" TEXT PRIMARY KEY NOT NULL,
    "digest" TEXT NOT NULL
  )`,
  `ALTER TABLE sync_state ADD COLUMN "bootstrapCursor" TEXT`,
  `ALTER TABLE sync_state ADD COLUMN "bootstrapSince" INTEGER`,
  `ALTER TABLE sync_state ADD COLUMN "bootstrapReceived" INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE sync_state ADD COLUMN "bootstrapTotal" INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE sync_state ADD COLUMN "pendingAccountGate" INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE sync_state ADD COLUMN "welcomeSeen" INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE sync_state ADD COLUMN "mergedPhoneWorkouts" INTEGER`,
  `ALTER TABLE sync_state ADD COLUMN "mergedAccountWorkouts" INTEGER`,
  `ALTER TABLE sync_state ADD COLUMN "firstUploadTotal" INTEGER`,
  `ALTER TABLE sync_state ADD COLUMN "loginPhoneWorkouts" INTEGER`,
  `ALTER TABLE sync_state ADD COLUMN "loginAccountWorkouts" INTEGER`,
  resetGuestCounter,
];
