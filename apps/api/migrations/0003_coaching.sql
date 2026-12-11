-- V3 coach-student links (docs/V3-PLAN.md section 1). Every new table carries a nullable org_id so
-- gyms can be added later without migrating them (permissions all go through canCoach).
ALTER TABLE users ADD COLUMN display_name TEXT;

CREATE TABLE coach_invites (
  id TEXT PRIMARY KEY,
  coach_id TEXT NOT NULL REFERENCES users (id),
  -- HMAC of the code, never the code itself.
  code_hash TEXT NOT NULL UNIQUE,
  max_uses INTEGER NOT NULL,
  uses INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL,
  org_id TEXT
);
CREATE INDEX coach_invites_coach ON coach_invites (coach_id, created_at);

CREATE TABLE coach_links (
  id TEXT PRIMARY KEY,
  coach_id TEXT NOT NULL REFERENCES users (id),
  student_id TEXT NOT NULL REFERENCES users (id),
  status TEXT NOT NULL CHECK (status IN ('active', 'ended')),
  invite_id TEXT REFERENCES coach_invites (id),
  created_at TEXT NOT NULL,
  ended_at TEXT,
  ended_by TEXT,
  org_id TEXT
);
-- One active link per pair; ended ones pile up as history.
CREATE UNIQUE INDEX coach_links_active_pair ON coach_links (coach_id, student_id) WHERE status = 'active';
CREATE INDEX coach_links_student ON coach_links (student_id, status);
CREATE INDEX coach_links_coach ON coach_links (coach_id, status);
CREATE INDEX coach_links_invite ON coach_links (invite_id);

CREATE TABLE invite_responses (
  invite_id TEXT NOT NULL REFERENCES coach_invites (id),
  student_id TEXT NOT NULL REFERENCES users (id),
  response TEXT NOT NULL CHECK (response IN ('accepted', 'rejected')),
  at TEXT NOT NULL,
  PRIMARY KEY (invite_id, student_id)
);
CREATE INDEX invite_responses_student ON invite_responses (student_id);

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
