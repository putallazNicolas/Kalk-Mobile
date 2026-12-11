/**
 * The single permission gate of every /coach endpoint (docs/V3-PLAN.md section 2): a coach may touch a
 * student's data only while an active link joins them. Gyms (org_id) will widen this one function.
 */
export async function canCoach(
  db: D1Database,
  coachId: string,
  studentId: string,
): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT 1 AS ok FROM coach_links
       WHERE coach_id = ? AND student_id = ? AND status = 'active'`,
    )
    .bind(coachId, studentId)
    .first();
  return row !== null;
}

/** The ids among `studentIds` that `coachId` has an active link with (the batch form of {@link canCoach}). */
export async function coachedStudents(
  db: D1Database,
  coachId: string,
  studentIds: readonly string[],
): Promise<Set<string>> {
  const linked = new Set<string>();
  const CHUNK = 50;
  for (let i = 0; i < studentIds.length; i += CHUNK) {
    const chunk = studentIds.slice(i, i + CHUNK);
    const { results } = await db
      .prepare(
        `SELECT student_id FROM coach_links
         WHERE coach_id = ? AND status = 'active' AND student_id IN (${chunk.map(() => '?').join(',')})`,
      )
      .bind(coachId, ...chunk)
      .all<{ student_id: string }>();
    for (const r of results) linked.add(r.student_id);
  }
  return linked;
}
