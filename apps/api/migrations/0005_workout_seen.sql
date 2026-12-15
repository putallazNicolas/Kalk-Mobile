-- Panel W2 «Entrenos sin mirar»: the start of the newest workout of a student the coach has opened
-- (POST /coach/students/:id/seen). Lives on the link, so it is per (coach, student) and ending the
-- link drops it. NULL = the coach never opened one.
ALTER TABLE coach_links ADD COLUMN last_seen_workout_at TEXT;
