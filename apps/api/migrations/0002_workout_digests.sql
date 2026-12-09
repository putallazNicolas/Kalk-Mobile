-- Empty-phone bootstrap (docs/V2-PLAN.md section 9): group history rows by workout and keep a
-- precomputed digest per workout.
ALTER TABLE sync_rows ADD COLUMN workout_id TEXT;
CREATE INDEX sync_rows_owner_workout ON sync_rows (owner_id, workout_id);
-- A "workout" row is its own workout; its children get workout_id from the phones on their next push.
UPDATE sync_rows SET workout_id = id WHERE entity = 'workout';

CREATE TABLE workout_digests (
  owner_id TEXT NOT NULL,
  workout_id TEXT NOT NULL,
  -- WorkoutDigest as JSON; NULL until first computed.
  payload TEXT,
  -- 1 = the workout's rows changed since payload was computed.
  dirty INTEGER NOT NULL DEFAULT 1,
  -- users.seq when it first became stale (kept while stale); 0 = stale before any snapshot.
  dirty_seq INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (owner_id, workout_id)
);
CREATE INDEX workout_digests_dirty ON workout_digests (owner_id, dirty, updated_at);

-- Existing workouts get their digest computed on demand.
INSERT INTO workout_digests (owner_id, workout_id, payload, dirty, updated_at)
SELECT owner_id, id, NULL, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM sync_rows WHERE entity = 'workout' AND deleted_at IS NULL;
