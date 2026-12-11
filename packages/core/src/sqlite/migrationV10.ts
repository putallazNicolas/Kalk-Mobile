import { SYNCED_TABLE_COMMENTS, triggerSql } from './migrationV8';
import type { MigrationStep } from './migrations';

/**
 * v10 (V3, docs/V3-PLAN.md §11): the local base for coach and student.
 *
 * - `exercises.authorId`: who wrote the exercise. A coach's exercise copied to the catalog has
 *   `authorId` ≠ `ownerId` and is read-only. NULL = the owner (every row before v10).
 * - `routines.authorName`: the coach's name when the program was assigned ("armado por Lucía").
 *   (`routines.authorId` has existed since v8.)
 * - `workout_comments`: a coach's comments on the workouts. The phone only stores what it pulls and
 *   writes `readAt`; same outbox triggers as the other synced tables. No foreign key to `workouts`:
 *   a comment arrives even when the workout is only a summary on this phone.
 * Column names follow the rest of the schema (camelCase, as the entities).
 */
export const MIGRATION_V10_STEPS: MigrationStep[] = [
  `ALTER TABLE exercises ADD COLUMN "authorId" TEXT`,
  `ALTER TABLE routines ADD COLUMN "authorName" TEXT`,
  `CREATE TABLE workout_comments (
    "id" TEXT PRIMARY KEY NOT NULL,
    "workoutId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TEXT NOT NULL,
    "updatedAt" TEXT NOT NULL,
    "readAt" TEXT,
    "deletedAt" TEXT
  )`,
  `CREATE INDEX idx_workout_comments_workout ON workout_comments("workoutId", "createdAt")`,
  ...triggerSql(SYNCED_TABLE_COMMENTS),
];
