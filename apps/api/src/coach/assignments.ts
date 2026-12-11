import {
  ASSIGN_MAX_STUDENTS,
  nextHlc,
  type ApiErrorCode,
  type AssignProgramResponse,
  type AssignmentDetailResponse,
  type AssignmentsResponse,
  type ProgramAssignment,
  type UpdateAssignmentResponse,
} from '@gym/core';
import type { Context } from 'hono';
import { Hono } from 'hono';
import { readJson, requireAuth, type AppEnv, type Deps } from '../auth';
import { NAME_SQL } from './links';
import { canCoach, coachedStudents } from './permissions';
import {
  buildExerciseRows,
  buildProgramRows,
  parseProgram,
  rowsToProgram,
  type BuildContext,
} from './program';

type Ctx = Context<AppEnv>;
type Obj = Record<string, unknown>;

/** Rows of one program entity set (not the shared exercises). */
const PROGRAM_ROW_ENTITIES = [
  'routine',
  'routineWeek',
  'routineDay',
  'plannedGroup',
  'plannedExercise',
];
/** Statements of one batch: D1 allows 1000 queries per invocation, so a big assignment stays far under. */
const ROWS_PER_INSERT = 12;
/** Rows written by one assign call over all students (keeps the call within D1's per-invocation limits). */
const MAX_ASSIGN_ROWS = 3000;
const ID_RE = /^[A-Za-z0-9_.:-]{1,200}$/;

function fail(c: Ctx, status: 400 | 404 | 409, error: ApiErrorCode, extra?: Obj) {
  return c.json({ error, ...extra }, status);
}

interface AssignmentRow {
  id: string;
  coach_id: string;
  student_id: string;
  routine_id: string;
  source_routine_id: string | null;
  version: number;
  start_week: number;
  name: string;
  created_at: string;
  updated_at: string;
}

const ASSIGNMENT_COLUMNS =
  'id, coach_id, student_id, routine_id, source_routine_id, version, start_week, name, created_at, updated_at';

function toAssignment(r: AssignmentRow): ProgramAssignment {
  return {
    id: r.id,
    studentId: r.student_id,
    routineId: r.routine_id,
    ...(r.source_routine_id === null ? {} : { sourceRoutineId: r.source_routine_id }),
    startWeek: r.start_week,
    name: r.name,
    version: r.version,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

interface StoredRow {
  entity: string;
  id: string;
  payload: string | null;
  updated_at: string;
  deleted_at: string | null;
}

/** The program's rows of an assignment as the student has them (tombstones included). */
async function storedRows(
  db: D1Database,
  a: Pick<AssignmentRow, 'id' | 'student_id' | 'coach_id'>,
) {
  const { results } = await db
    .prepare(
      `SELECT entity, id, payload, updated_at, deleted_at FROM sync_rows
       WHERE owner_id = ?1 AND author_id = ?2
         AND entity IN (${PROGRAM_ROW_ENTITIES.map((_, i) => `?${i + 6}`).join(',')})
         AND (id = ?3 OR substr(id, 1, ?4) = ?5)`,
    )
    .bind(a.student_id, a.coach_id, a.id, a.id.length + 1, `${a.id}:`, ...PROGRAM_ROW_ENTITIES)
    .all<StoredRow>();
  return results;
}

/** Same rows as {@link storedRows} for the shared copies of the coach's exercises, by id. */
async function storedExercises(db: D1Database, studentId: string, coachId: string, ids: string[]) {
  const found = new Map<string, StoredRow>();
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    if (chunk.length === 0) continue;
    const { results } = await db
      .prepare(
        `SELECT entity, id, payload, updated_at, deleted_at FROM sync_rows
         WHERE entity = 'exercise' AND owner_id = ? AND author_id = ? AND id IN (${chunk.map(() => '?').join(',')})`,
      )
      .bind(studentId, coachId, ...chunk)
      .all<StoredRow>();
    for (const r of results) found.set(r.id, r);
  }
  return found;
}

/** Row content without the fields that change on every write. */
function essence(payload: Obj): string {
  const kept = Object.entries(payload)
    .filter(([k]) => k !== 'updatedAt' && k !== 'createdAt')
    .sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify(kept);
}

const stampFor = (stored: string | undefined, nowMs: number, coachId: string) =>
  nextHlc(stored, nowMs, undefined, `coach:${coachId}`);

interface Write {
  entity: string;
  id: string;
  /** null = tombstone. */
  payload: Obj | null;
  stamp: string;
}

/** Statement that writes one row of the student's (insert or overwrite of the coach's own row). */
function upsertRow(
  db: D1Database,
  w: Write,
  studentId: string,
  coachId: string,
  nowIso: string,
  n: number,
  k: number,
  guard?: { id: string; rev: string },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO sync_rows (entity, id, owner_id, author_id, payload, updated_at, device_id, deleted_at, server_seq)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, (SELECT seq FROM users WHERE id = ?3) - ?9 + ?10
       WHERE ?11 = '' OR EXISTS (SELECT 1 FROM program_assignments WHERE id = ?11 AND rev = ?12)
       ON CONFLICT (entity, id) DO UPDATE SET
         payload = excluded.payload, updated_at = excluded.updated_at, device_id = excluded.device_id,
         deleted_at = excluded.deleted_at, server_seq = excluded.server_seq
       WHERE sync_rows.owner_id = excluded.owner_id AND sync_rows.author_id = excluded.author_id`,
    )
    .bind(
      w.entity,
      w.id,
      studentId,
      coachId,
      w.payload === null ? null : JSON.stringify(w.payload),
      w.stamp,
      `coach:${coachId}`,
      w.payload === null ? nowIso : null,
      n,
      k + 1,
      guard?.id ?? '',
      guard?.rev ?? '',
    );
}

/** Fresh rows in as few statements as possible (several VALUES per statement). */
function insertRows(
  db: D1Database,
  rows: Write[],
  studentId: string,
  coachId: string,
  n: number,
  firstK: number,
): D1PreparedStatement[] {
  const statements: D1PreparedStatement[] = [];
  for (let i = 0; i < rows.length; i += ROWS_PER_INSERT) {
    const chunk = rows.slice(i, i + ROWS_PER_INSERT);
    const values = chunk
      .map(
        (_, j) =>
          `(?, ?, ?, ?, ?, ?, ?, (SELECT seq FROM users WHERE id = ?) - ${n} + ${firstK + i + j + 1})`,
      )
      .join(', ');
    statements.push(
      db
        .prepare(
          `INSERT INTO sync_rows (entity, id, owner_id, author_id, payload, updated_at, device_id, server_seq)
           VALUES ${values}`,
        )
        .bind(
          ...chunk.flatMap((w) => [
            w.entity,
            w.id,
            studentId,
            coachId,
            JSON.stringify(w.payload),
            w.stamp,
            `coach:${coachId}`,
            studentId,
          ]),
        ),
    );
  }
  return statements;
}

async function coachName(db: D1Database, coachId: string): Promise<string> {
  const row = await db
    .prepare(`SELECT ${NAME_SQL('u')} AS name FROM users u WHERE u.id = ?`)
    .bind(coachId)
    .first<{ name: string }>();
  return row?.name ?? '';
}

export function assignmentRoutes(deps: Deps): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  const clock = () => (deps.now ?? Date.now)();
  routes.use('/coach/assignments', requireAuth(deps));
  routes.use('/coach/assignments/*', requireAuth(deps));
  routes.use('/coach/students/:studentId/assignments', requireAuth(deps));

  /** The caller's assignment with an active link, or null (plain 404 for everything else). */
  async function ownAssignment(c: Ctx, id: string): Promise<AssignmentRow | null> {
    const row = await c.env.DB.prepare(
      `SELECT ${ASSIGNMENT_COLUMNS} FROM program_assignments WHERE id = ? AND coach_id = ?`,
    )
      .bind(id, c.var.user.id)
      .first<AssignmentRow>();
    if (!row || !(await canCoach(c.env.DB, row.coach_id, row.student_id))) return null;
    return row;
  }

  async function detail(db: D1Database, a: AssignmentRow): Promise<AssignmentDetailResponse> {
    const rows = (await storedRows(db, a))
      .filter((r) => r.deleted_at === null && r.payload !== null)
      .map((r) => ({ entity: r.entity, payload: JSON.parse(r.payload!) as Obj }));
    const exerciseIds = [
      ...new Set(
        rows.filter((r) => r.entity === 'plannedExercise').map((r) => String(r.payload.exerciseId)),
      ),
    ].filter((id) => id.startsWith('cx:'));
    const stored = await storedExercises(db, a.student_id, a.coach_id, exerciseIds);
    const exercises = new Map<string, Obj>();
    for (const [id, r] of stored) {
      if (r.deleted_at === null && r.payload !== null) {
        exercises.set(id, JSON.parse(r.payload) as Obj);
      }
    }
    return {
      assignment: toAssignment(a),
      program: rowsToProgram(rows, exercises, a.student_id, a.coach_id),
    };
  }

  // POST /coach/assignments
  routes.post('/coach/assignments', async (c) => {
    const body = await readJson(c);
    const studentIds = body?.studentIds;
    if (
      !Array.isArray(studentIds) ||
      studentIds.length < 1 ||
      studentIds.length > ASSIGN_MAX_STUDENTS ||
      studentIds.some((s) => typeof s !== 'string' || !ID_RE.test(s)) ||
      new Set(studentIds).size !== studentIds.length
    ) {
      return fail(c, 400, 'invalid_request');
    }
    const program = parseProgram(body?.program);
    if (typeof program === 'string') return fail(c, 400, 'invalid_request', { reason: program });
    const startWeek = body?.startWeek ?? 0;
    if (
      typeof startWeek !== 'number' ||
      !Number.isInteger(startWeek) ||
      startWeek < 0 ||
      startWeek >= program.weeks.length
    ) {
      return fail(c, 400, 'invalid_request');
    }
    const source = body?.sourceRoutineId;
    if (source !== undefined && (typeof source !== 'string' || !ID_RE.test(source))) {
      return fail(c, 400, 'invalid_request');
    }

    const db = c.env.DB;
    const coachId = c.var.user.id;
    const students = studentIds as string[];
    // Everybody needs an active link: one without it fails the whole call, the same 404.
    const linked = await coachedStudents(db, coachId, students);
    if (students.some((s) => !linked.has(s))) return fail(c, 404, 'not_found');

    const nowMs = clock();
    const nowIso = new Date(nowMs).toISOString();
    const name = await coachName(db, coachId);
    const statements: D1PreparedStatement[] = [];
    const created: ProgramAssignment[] = [];
    let total = 0;
    const perStudent: { studentId: string; assignmentId: string; ctx: BuildContext }[] = [];
    for (const studentId of students) {
      const assignmentId = crypto.randomUUID();
      perStudent.push({
        studentId,
        assignmentId,
        ctx: { assignmentId, studentId, coachId, coachName: name, nowIso },
      });
    }
    for (const { studentId, assignmentId, ctx } of perStudent) {
      const stamp = stampFor(undefined, nowMs, coachId);
      const fresh = buildProgramRows(program, ctx).map<Write>((r) => ({
        entity: r.entity,
        id: r.id,
        payload: r.payload,
        stamp,
      }));
      // The coach's exercises are shared by all their programs for this student: write only what changed.
      const exerciseRows = buildExerciseRows(program, ctx);
      const existing = await storedExercises(
        db,
        studentId,
        coachId,
        exerciseRows.map((r) => r.id),
      );
      const exerciseWrites: Write[] = [];
      for (const r of exerciseRows) {
        const old = existing.get(r.id);
        if (old && old.deleted_at === null && old.payload !== null) {
          if (essence(JSON.parse(old.payload) as Obj) === essence(r.payload)) continue;
        }
        exerciseWrites.push({
          entity: r.entity,
          id: r.id,
          payload: r.payload,
          stamp: stampFor(old?.updated_at, nowMs, coachId),
        });
      }
      const n = fresh.length + exerciseWrites.length;
      total += n;
      if (total > MAX_ASSIGN_ROWS) return fail(c, 400, 'invalid_request', { reason: 'too_large' });
      statements.push(
        db.prepare('UPDATE users SET seq = seq + ? WHERE id = ?').bind(n, studentId),
        db
          .prepare(
            `INSERT INTO program_assignments (id, coach_id, student_id, routine_id, source_routine_id,
               version, created_at, updated_at, start_week, name, rev)
             VALUES (?1, ?2, ?3, ?1, ?4, 1, ?5, ?5, ?6, ?7, ?8)`,
          )
          .bind(
            assignmentId,
            coachId,
            studentId,
            source ?? null,
            nowIso,
            startWeek,
            program.name,
            crypto.randomUUID(),
          ),
        ...insertRows(db, fresh, studentId, coachId, n, 0),
        ...exerciseWrites.map((w, k) =>
          upsertRow(db, w, studentId, coachId, nowIso, n, fresh.length + k),
        ),
      );
      created.push({
        id: assignmentId,
        studentId,
        routineId: assignmentId,
        ...(source === undefined ? {} : { sourceRoutineId: source }),
        startWeek,
        name: program.name,
        version: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
    await db.batch(statements);
    return c.json({ assignments: created } satisfies AssignProgramResponse, 201);
  });

  // GET /coach/students/:studentId/assignments
  routes.get('/coach/students/:studentId/assignments', async (c) => {
    const studentId = c.req.param('studentId');
    if (!(await canCoach(c.env.DB, c.var.user.id, studentId))) return fail(c, 404, 'not_found');
    const { results } = await c.env.DB.prepare(
      `SELECT ${ASSIGNMENT_COLUMNS} FROM program_assignments
       WHERE coach_id = ? AND student_id = ? ORDER BY created_at, id`,
    )
      .bind(c.var.user.id, studentId)
      .all<AssignmentRow>();
    return c.json({ assignments: results.map(toAssignment) } satisfies AssignmentsResponse);
  });

  // GET /coach/assignments/:id
  routes.get('/coach/assignments/:id', async (c) => {
    const a = await ownAssignment(c, c.req.param('id'));
    if (!a) return fail(c, 404, 'not_found');
    return c.json(await detail(c.env.DB, a));
  });

  // PUT /coach/assignments/:id: diff against the stored rows; the student's isActive/archived stay.
  routes.put('/coach/assignments/:id', async (c) => {
    const body = await readJson(c);
    const base = body?.baseVersion;
    if (typeof base !== 'number' || !Number.isInteger(base) || base < 1) {
      return fail(c, 400, 'invalid_request');
    }
    const program = parseProgram(body?.program);
    if (typeof program === 'string') return fail(c, 400, 'invalid_request', { reason: program });

    const db = c.env.DB;
    const a = await ownAssignment(c, c.req.param('id'));
    if (!a) return fail(c, 404, 'not_found');
    const conflict = async () =>
      fail(c, 409, 'version_conflict', { current: await currentOf(a.id) });
    const currentOf = async (id: string) => {
      const row = await db
        .prepare(`SELECT ${ASSIGNMENT_COLUMNS} FROM program_assignments WHERE id = ?`)
        .bind(id)
        .first<AssignmentRow>();
      return row ? await detail(db, row) : null;
    };
    if (a.version !== base) return conflict();

    const nowMs = clock();
    const nowIso = new Date(nowMs).toISOString();
    const { assignmentId, studentId, coachId } = {
      assignmentId: a.id,
      studentId: a.student_id,
      coachId: a.coach_id,
    };
    const ctx: BuildContext = {
      assignmentId,
      studentId,
      coachId,
      coachName: await coachName(db, coachId),
      nowIso,
    };
    const stored = new Map((await storedRows(db, a)).map((r) => [`${r.entity}/${r.id}`, r]));
    const built = buildProgramRows(program, ctx);
    const writes: Write[] = [];
    const seen = new Set<string>();
    for (const r of built) {
      const key = `${r.entity}/${r.id}`;
      seen.add(key);
      if (r.entity === 'routine') continue; // merged in SQL below: keeps isActive and archived
      const old = stored.get(key);
      if (old && old.deleted_at === null && old.payload !== null) {
        const before = JSON.parse(old.payload) as Obj;
        if (essence(before) === essence(r.payload)) continue;
        // Keep the original creation date of a row that changed.
        r.payload.createdAt = before.createdAt ?? r.payload.createdAt;
        if (before.createdAt === undefined) delete r.payload.createdAt;
      }
      writes.push({
        entity: r.entity,
        id: r.id,
        payload: r.payload,
        stamp: stampFor(old?.updated_at, nowMs, coachId),
      });
    }
    for (const [key, old] of stored) {
      if (seen.has(key) || old.deleted_at !== null) continue;
      writes.push({
        entity: old.entity,
        id: old.id,
        payload: null,
        stamp: stampFor(old.updated_at, nowMs, coachId),
      });
    }
    const exerciseRows = buildExerciseRows(program, ctx);
    const existing = await storedExercises(
      db,
      studentId,
      coachId,
      exerciseRows.map((r) => r.id),
    );
    for (const r of exerciseRows) {
      const old = existing.get(r.id);
      if (old && old.deleted_at === null && old.payload !== null) {
        if (essence(JSON.parse(old.payload) as Obj) === essence(r.payload)) continue;
      }
      writes.push({
        entity: r.entity,
        id: r.id,
        payload: r.payload,
        stamp: stampFor(old?.updated_at, nowMs, coachId),
      });
    }

    const routineStored = stored.get(`routine/${assignmentId}`);
    const routineStamp = stampFor(routineStored?.updated_at, nowMs, coachId);
    const n = writes.length + 1;
    const rev = crypto.randomUUID();
    const startWeek = Math.min(a.start_week, program.weeks.length - 1);
    const guard = { id: assignmentId, rev };
    const batch = await db.batch([
      // The compare-and-set: every statement below only acts if it won.
      db
        .prepare(
          `UPDATE program_assignments SET version = version + 1, updated_at = ?1, name = ?2, start_week = ?3, rev = ?4
           WHERE id = ?5 AND coach_id = ?6 AND version = ?7`,
        )
        .bind(nowIso, program.name, startWeek, rev, assignmentId, coachId, base),
      db
        .prepare(
          `UPDATE users SET seq = seq + ?1 WHERE id = ?2
             AND EXISTS (SELECT 1 FROM program_assignments WHERE id = ?3 AND rev = ?4)`,
        )
        .bind(n, studentId, assignmentId, rev),
      // The routine row keeps whatever isActive/archived the student has now.
      db
        .prepare(
          `UPDATE sync_rows SET payload = json_set(payload, '$.name', ?1, '$.authorName', ?2, '$.updatedAt', ?3),
             updated_at = ?4, device_id = ?5, deleted_at = NULL,
             server_seq = (SELECT seq FROM users WHERE id = ?6) - ?7 + 1
           WHERE entity = 'routine' AND id = ?8 AND owner_id = ?6 AND author_id = ?9
             AND EXISTS (SELECT 1 FROM program_assignments WHERE id = ?8 AND rev = ?10)`,
        )
        .bind(
          program.name,
          ctx.coachName,
          nowIso,
          routineStamp,
          `coach:${coachId}`,
          studentId,
          n,
          assignmentId,
          coachId,
          rev,
        ),
      ...writes.map((w, k) => upsertRow(db, w, studentId, coachId, nowIso, n, k + 1, guard)),
    ]);
    if ((batch[0]?.meta.changes ?? 0) === 0) return conflict();
    const row = await db
      .prepare(`SELECT ${ASSIGNMENT_COLUMNS} FROM program_assignments WHERE id = ?`)
      .bind(assignmentId)
      .first<AssignmentRow>();
    return c.json({ assignment: toAssignment(row!) } satisfies UpdateAssignmentResponse);
  });

  // DELETE /coach/assignments/:id: tombstones for the whole program (the shared exercises stay).
  routes.delete('/coach/assignments/:id', async (c) => {
    const db = c.env.DB;
    const a = await ownAssignment(c, c.req.param('id'));
    if (!a) return fail(c, 404, 'not_found');
    const nowMs = clock();
    const nowIso = new Date(nowMs).toISOString();
    const live = (await storedRows(db, a)).filter((r) => r.deleted_at === null);
    const n = live.length;
    const statements: D1PreparedStatement[] = [];
    if (n > 0) {
      statements.push(
        db.prepare('UPDATE users SET seq = seq + ? WHERE id = ?').bind(n, a.student_id),
      );
      live.forEach((r, k) => {
        statements.push(
          db
            .prepare(
              `UPDATE sync_rows SET payload = NULL, deleted_at = ?1, updated_at = ?2, device_id = ?3,
                 server_seq = (SELECT seq FROM users WHERE id = ?4) - ?5 + ?6
               WHERE entity = ?7 AND id = ?8 AND owner_id = ?4 AND author_id = ?9`,
            )
            .bind(
              nowIso,
              stampFor(r.updated_at, nowMs, a.coach_id),
              `coach:${a.coach_id}`,
              a.student_id,
              n,
              k + 1,
              r.entity,
              r.id,
              a.coach_id,
            ),
        );
      });
    }
    statements.push(db.prepare('DELETE FROM program_assignments WHERE id = ?').bind(a.id));
    await db.batch(statements);
    return c.body(null, 204);
  });

  return routes;
}
