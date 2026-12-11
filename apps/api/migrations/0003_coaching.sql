-- V3 coach-student links (docs/V3-PLAN.md section 1). Every new table carries a nullable org_id so
-- gyms can be added later without migrating them (permissions all go through canCoach).
ALTER TABLE users ADD COLUMN display_name TEXT;

-- One person, one use, 24 hours (docs/V3-PLAN.md section 3). The code is stored as is: the coach sees it
-- in their list. "expired" is not stored: a pending invite past expires_at is expired.
CREATE TABLE coach_invites (
  id TEXT PRIMARY KEY,
  coach_id TEXT NOT NULL REFERENCES users (id),
  label TEXT,
  -- The 4 characters after "KLK-".
  code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'revoked')),
  expires_at TEXT NOT NULL,
  responded_at TEXT,
  created_at TEXT NOT NULL,
  org_id TEXT
);
CREATE INDEX coach_invites_coach ON coach_invites (coach_id, created_at);
-- Live codes are unique (an expired one that was never answered keeps its code reserved).
CREATE UNIQUE INDEX coach_invites_pending_code ON coach_invites (code) WHERE status = 'pending';

CREATE TABLE coach_links (
  id TEXT PRIMARY KEY,
  coach_id TEXT NOT NULL REFERENCES users (id),
  student_id TEXT NOT NULL REFERENCES users (id),
  status TEXT NOT NULL CHECK (status IN ('active', 'ended')),
  invite_id TEXT REFERENCES coach_invites (id),
  created_at TEXT NOT NULL,
  -- When the student accepted that the coach sees all their routines and workouts.
  consent_at TEXT NOT NULL,
  ended_at TEXT,
  ended_by TEXT,
  org_id TEXT
);
-- One active link per pair; ended ones pile up as history.
CREATE UNIQUE INDEX coach_links_active_pair ON coach_links (coach_id, student_id) WHERE status = 'active';
CREATE INDEX coach_links_student ON coach_links (student_id, status);
CREATE INDEX coach_links_coach ON coach_links (coach_id, status);
CREATE INDEX coach_links_invite ON coach_links (invite_id);

-- Used by the next PR (assigned programs); created now so the account deletion already covers it.
CREATE TABLE program_assignments (
  id TEXT PRIMARY KEY,
  coach_id TEXT NOT NULL REFERENCES users (id),
  student_id TEXT NOT NULL REFERENCES users (id),
  routine_id TEXT NOT NULL,
  source_routine_id TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  org_id TEXT
);
CREATE INDEX program_assignments_pair ON program_assignments (coach_id, student_id);
CREATE INDEX program_assignments_student ON program_assignments (student_id);
