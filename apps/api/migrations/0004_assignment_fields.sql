-- Assigned programs (docs/V3-PLAN.md section 4): the week the student starts on, the routine name (for
-- lists without reading the rows) and a revision token that makes a PUT atomic with its row writes.
ALTER TABLE program_assignments ADD COLUMN start_week INTEGER NOT NULL DEFAULT 0;
ALTER TABLE program_assignments ADD COLUMN name TEXT NOT NULL DEFAULT '';
ALTER TABLE program_assignments ADD COLUMN rev TEXT NOT NULL DEFAULT '';
