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
