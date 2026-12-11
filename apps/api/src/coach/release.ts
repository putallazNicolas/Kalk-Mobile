import { nextHlc } from '@gym/core';

/** Sync entities that make up an assigned program (docs/V3-PLAN.md section 6). */
const PROGRAM_ENTITIES = [
  'routine',
  'routineWeek',
  'routineDay',
  'plannedExercise',
  'plannedGroup',
  'exercise',
] as const;

interface ProgramRow {
  entity: string;
  id: string;
  payload: string | null;
  updated_at: string;
}

/**
 * Statements that hand every program row the coach wrote for this student over to the student:
 * author_id (and payload.authorId) become the student's, authorName stays ("armado por Lucía"), and
 * each row gets a fresh stamp and a fresh server_seq from the student's counter, so their phones pull
 * and unlock them. The coach's assignments for that student are deleted. All of it goes in one batch.
 */
export async function releaseStatements(
  db: D1Database,
  coachId: string,
  studentId: string,
  nowMs: number,
): Promise<D1PreparedStatement[]> {
  const { results } = await db
    .prepare(
      `SELECT entity, id, payload, updated_at FROM sync_rows
       WHERE owner_id = ?1 AND author_id = ?2 AND entity IN (${PROGRAM_ENTITIES.map(() => '?').join(',')})`,
    )
    .bind(studentId, coachId, ...PROGRAM_ENTITIES)
    .all<ProgramRow>();

  const statements: D1PreparedStatement[] = [];
  const n = results.length;
  if (n > 0) {
    statements.push(db.prepare('UPDATE users SET seq = seq + ? WHERE id = ?').bind(n, studentId));
    results.forEach((row, k) => {
      let payload = row.payload;
      if (payload !== null) {
        const parsed = JSON.parse(payload) as Record<string, unknown>;
        parsed.authorId = studentId;
        payload = JSON.stringify(parsed);
      }
      // Never lower than the stored stamp: nextHlc bumps the counter when the milliseconds tie.
      const updatedAt = nextHlc(row.updated_at, nowMs, undefined, 'server');
      // Guarded by the stamp read above: a row the student pushed meanwhile is left alone.
      statements.push(
        db
          .prepare(
            `UPDATE sync_rows SET author_id = ?1, payload = ?2, updated_at = ?3, device_id = 'server',
               server_seq = (SELECT seq FROM users WHERE id = ?1) - ?4 + ?5
             WHERE entity = ?6 AND id = ?7 AND owner_id = ?1 AND author_id = ?8 AND updated_at = ?9`,
          )
          .bind(
            studentId,
            payload,
            updatedAt,
            n,
            k + 1,
            row.entity,
            row.id,
            coachId,
            row.updated_at,
          ),
      );
    });
  }
  statements.push(
    db
      .prepare('DELETE FROM program_assignments WHERE coach_id = ? AND student_id = ?')
      .bind(coachId, studentId),
  );
  return statements;
}

/** Runs {@link releaseStatements}: the programs `coachId` assigned to `studentId` become the student's. */
export async function releasePrograms(
  db: D1Database,
  coachId: string,
  studentId: string,
  nowMs: number,
): Promise<void> {
  await db.batch(await releaseStatements(db, coachId, studentId, nowMs));
}

/**
 * The cleanup DELETE /account runs for a user (docs/V3-PLAN.md section 6): programs given to their
 * students are released first, then every link of theirs (both roles), their invite responses,
 * invites and assignments go. Their sync rows are deleted by the caller.
 */
export async function removeCoachingData(
  db: D1Database,
  userId: string,
  nowMs: number,
): Promise<void> {
  const { results } = await db
    .prepare('SELECT DISTINCT student_id FROM coach_links WHERE coach_id = ? AND status = ?')
    .bind(userId, 'active')
    .all<{ student_id: string }>();
  for (const { student_id } of results) await releasePrograms(db, userId, student_id, nowMs);
  await db.batch([
    db.prepare('DELETE FROM coach_links WHERE coach_id = ?1 OR student_id = ?1').bind(userId),
    db
      .prepare(
        `DELETE FROM invite_responses WHERE student_id = ?1
           OR invite_id IN (SELECT id FROM coach_invites WHERE coach_id = ?1)`,
      )
      .bind(userId),
    db.prepare('DELETE FROM coach_invites WHERE coach_id = ?').bind(userId),
    db
      .prepare('DELETE FROM program_assignments WHERE coach_id = ?1 OR student_id = ?1')
      .bind(userId),
  ]);
}
