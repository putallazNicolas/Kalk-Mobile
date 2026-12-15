import {
  COACH_WORKOUTS_PAGE_MAX,
  COMMENT_MAX_LENGTH,
  nextHlc,
  type ApiErrorCode,
  type CoachStudent,
  type CoachStudentProgressPoint,
  type CoachStudentProgressResponse,
  type CoachStudentRecord,
  type CoachStudentRecordsResponse,
  type CoachStudentExercise,
  type CoachStudentExercisesResponse,
  type CoachStudentRoutine,
  type CoachStudentRoutinesResponse,
  type CoachStudentsResponse,
  type MarkWorkoutSeenResponse,
  type CoachWorkoutDetailResponse,
  type CoachWorkoutItem,
  type CoachWorkoutsResponse,
  type CommentResponse,
  type ProgramDoc,
  type ProgramDayDoc,
  type WorkoutComment,
  type WorkoutDigest,
  type WorkoutPlanDiff,
} from '@gym/core';
import { Hono, type Context } from 'hono';
import { readJson, requireAuth, type AppEnv, type Deps } from '../auth';
import { recomputeDirty } from '../digests';
import { ROW_COLUMNS, rowToChange, type StoredRow } from '../rows';
import { NAME_SQL } from './links';
import { canCoach } from './permissions';

type Ctx = Context<AppEnv>;

const DEFAULT_PAGE = 20;
/** Digests recomputed per follow-up request (the same budget as a push). */
const RECOMPUTE_BUDGET = 25;
const IN_CHUNK = 90;

function fail(c: Ctx, status: 400 | 404, error: ApiErrorCode) {
  return c.json({ error }, status);
}

interface WorkoutRef {
  id: string;
  started_at: string;
  routine_id: string | null;
  notes: string | null;
}

/**
 * The caller's program per linked student, in two queries for the whole list: the student's active
 * routine authored by the coach (name) and the busiest week of it (days per week).
 */
async function programsOf(
  db: D1Database,
  coachId: string,
): Promise<Map<string, { programName: string; weeklyTarget: number }>> {
  const mine = `owner_id IN (SELECT student_id FROM coach_links WHERE coach_id = ?1 AND status = 'active')`;
  const [routines, days] = await Promise.all([
    db
      .prepare(
        `SELECT owner_id, id, json_extract(payload, '$.name') AS name FROM sync_rows
         WHERE entity = 'routine' AND author_id = ?1 AND ${mine} AND deleted_at IS NULL
           AND json_extract(payload, '$.isActive') = 1
           AND json_extract(payload, '$.archived') IS NOT 1
           AND json_extract(payload, '$.deletedAt') IS NULL
         ORDER BY updated_at DESC`,
      )
      .bind(coachId)
      .all<{ owner_id: string; id: string; name: string }>(),
    db
      .prepare(
        `SELECT json_extract(payload, '$.routineId') AS routine_id,
           COALESCE(json_extract(payload, '$.weekId'), '') AS week_id, COUNT(*) AS n
         FROM sync_rows
         WHERE entity = 'routineDay' AND ${mine} AND deleted_at IS NULL
           AND json_extract(payload, '$.deletedAt') IS NULL
         GROUP BY routine_id, week_id`,
      )
      .bind(coachId)
      .all<{ routine_id: string; week_id: string; n: number }>(),
  ]);
  const target = new Map<string, number>();
  const byRoutine = new Map<string, { week_id: string; n: number }[]>();
  for (const d of days.results)
    byRoutine.set(d.routine_id, [...(byRoutine.get(d.routine_id) ?? []), d]);
  for (const [routineId, weeks] of byRoutine) {
    // Days without a week belong to every week of the routine.
    const shared = weeks.find((w) => w.week_id === '')?.n ?? 0;
    const counts = weeks.filter((w) => w.week_id !== '').map((w) => w.n + shared);
    target.set(routineId, counts.length > 0 ? Math.max(...counts) : shared);
  }
  const out = new Map<string, { programName: string; weeklyTarget: number }>();
  for (const r of routines.results) {
    if (!out.has(r.owner_id))
      out.set(r.owner_id, { programName: r.name, weeklyTarget: target.get(r.id) ?? 0 });
  }
  return out;
}

/** The routine → author map of a student (tombstoned routines too: their workouts keep their origin). */
async function routineAuthors(db: D1Database, studentId: string) {
  const { results } = await db
    .prepare(`SELECT id, author_id FROM sync_rows WHERE owner_id = ? AND entity = 'routine'`)
    .bind(studentId)
    .all<{ id: string; author_id: string | null }>();
  return new Map(results.map((r) => [r.id, r.author_id ?? studentId]));
}

/** Reps of the heaviest set among the session's entries of one exercise, when it has any. */
function heaviestReps(
  sets: WorkoutDigest['exercises'],
): { bestSetReps: number } | Record<string, never> {
  let best: { weightKg: number; reps: number } | undefined;
  for (const e of sets) {
    const s = e.bestSet;
    if (
      s &&
      (!best || s.weightKg > best.weightKg || (s.weightKg === best.weightKg && s.reps > best.reps))
    )
      best = s;
  }
  return best && best.reps > 0 ? { bestSetReps: best.reps } : {};
}

function chunks<T>(list: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += IN_CHUNK) out.push(list.slice(i, i + IN_CHUNK));
  return out;
}

async function digestsOf(
  db: D1Database,
  studentId: string,
  ids: string[],
  nowIso: string,
): Promise<Map<string, WorkoutDigest>> {
  const map = new Map<string, WorkoutDigest>();
  if (ids.length === 0) return map;
  // Workouts that came in before digests existed (or by a path that did not flag them) get a stale row.
  await db.batch(
    ids.map((id) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO workout_digests (owner_id, workout_id, payload, dirty, updated_at, dirty_seq)
           VALUES (?1, ?2, NULL, 1, ?3, (SELECT seq FROM users WHERE id = ?1))`,
        )
        .bind(studentId, id, nowIso),
    ),
  );
  await recomputeDirty(db, studentId, RECOMPUTE_BUDGET, nowIso, {
    ids,
    since: Number.MAX_SAFE_INTEGER,
  });
  const found = await db.batch<{ payload: string | null }>(
    chunks(ids).map((chunk) =>
      db
        .prepare(
          `SELECT payload FROM workout_digests
           WHERE owner_id = ? AND dirty = 0 AND payload IS NOT NULL
             AND workout_id IN (${chunk.map(() => '?').join(',')})`,
        )
        .bind(studentId, ...chunk),
    ),
  );
  for (const res of found) {
    for (const r of res.results) {
      if (r.payload === null) continue;
      const digest = JSON.parse(r.payload) as WorkoutDigest;
      map.set(digest.workoutId, digest);
    }
  }
  return map;
}

/** The caller's live comments on a student's workouts, by workout. */
async function commentsOf(
  db: D1Database,
  coachId: string,
  studentId: string,
  workoutIds?: string[],
): Promise<Map<string, WorkoutComment[]>> {
  const { results } = await db
    .prepare(
      `SELECT payload FROM sync_rows
       WHERE owner_id = ? AND author_id = ? AND entity = 'workoutComment'
         AND deleted_at IS NULL AND payload IS NOT NULL`,
    )
    .bind(studentId, coachId)
    .all<{ payload: string }>();
  const wanted = workoutIds ? new Set(workoutIds) : undefined;
  const map = new Map<string, WorkoutComment[]>();
  for (const r of results) {
    const comment = JSON.parse(r.payload) as WorkoutComment;
    if (wanted && !wanted.has(comment.workoutId)) continue;
    const list = map.get(comment.workoutId) ?? [];
    list.push(comment);
    map.set(comment.workoutId, list);
  }
  for (const list of map.values()) list.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  return map;
}

function encodeCursor(startedAt: string, id: string): string {
  return btoa(JSON.stringify([startedAt, id]));
}

function decodeCursor(raw: string): [string, string] | null {
  try {
    const parsed: unknown = JSON.parse(atob(raw));
    return Array.isArray(parsed) &&
      parsed.length === 2 &&
      typeof parsed[0] === 'string' &&
      typeof parsed[1] === 'string'
      ? [parsed[0], parsed[1]]
      : null;
  } catch {
    return null;
  }
}

function parseLimit(raw: string | undefined): number | null {
  if (raw === undefined) return DEFAULT_PAGE;
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return n >= 1 && n <= COACH_WORKOUTS_PAGE_MAX ? n : null;
}

interface RawPayloadRow {
  entity: string;
  id: string;
  author_id: string | null;
  payload: string;
}

function buildRoutines(
  rows: RawPayloadRow[],
  coachId: string,
  studentId: string,
  assignmentOf: Map<string, string>,
): CoachStudentRoutine[] {
  const by = (entity: string) =>
    rows.filter((r) => r.entity === entity).map((r) => ({ ...r, p: JSON.parse(r.payload) }));
  const exercises = new Map(by('exercise').map((r) => [r.id, r.p as Record<string, unknown>]));
  const weeks = by('routineWeek');
  const days = by('routineDay');
  const planned = by('plannedExercise');
  const groups = by('plannedGroup').filter((g) => !g.p.deletedAt);
  const byOrder = (a: { p: { order?: number } }, b: { p: { order?: number } }) =>
    (a.p.order ?? 0) - (b.p.order ?? 0);

  return by('routine')
    .filter((r) => !r.p.deletedAt)
    .map((r): CoachStudentRoutine => {
      const authorId = r.author_id ?? studentId;
      const origin =
        authorId === coachId ? 'mine' : authorId === studentId ? 'student' : 'otherCoach';
      const used = new Set<string>();
      const routineWeeks = weeks
        .filter((w) => w.p.routineId === r.id)
        .sort(byOrder)
        .map((w) => ({
          id: w.id,
          ...(typeof w.p.name === 'string' ? { name: w.p.name as string } : {}),
          days: days
            .filter((d) => d.p.routineId === r.id && (d.p.weekId ?? w.id) === w.id)
            .sort(byOrder)
            .map((d): ProgramDayDoc => {
              const dayExercises = planned
                .filter((x) => x.p.dayId === d.id && !x.p.deletedAt)
                .sort(byOrder);
              for (const x of dayExercises) used.add(x.p.exerciseId as string);
              return {
                id: d.id,
                name: d.p.name as string,
                groups: groups
                  .filter((g) => g.p.dayId === d.id)
                  .map((g) => ({
                    id: g.id,
                    restBetweenExercisesSeconds: g.p.restBetweenExercisesSeconds as number,
                    restBetweenRoundsSeconds: g.p.restBetweenRoundsSeconds as number,
                  })),
                exercises: dayExercises.map((x) => ({
                  id: x.id,
                  exerciseId: x.p.exerciseId as string,
                  ...(typeof x.p.groupId === 'string' ? { groupId: x.p.groupId as string } : {}),
                  repsMode: x.p.repsMode as 'same' | 'perSet',
                  plannedSets: x.p.plannedSets as ProgramDayDoc['exercises'][number]['plannedSets'],
                  ...(typeof x.p.restSeconds === 'number'
                    ? { restSeconds: x.p.restSeconds as number }
                    : {}),
                })),
              };
            }),
        }));
      const program: ProgramDoc = {
        name: r.p.name as string,
        weeks: routineWeeks,
        exercises: [...used].flatMap((id) => {
          const e = exercises.get(id);
          return e
            ? [
                {
                  id,
                  name: e.name as string,
                  muscleGroup: e.muscleGroup as string,
                  ...(Array.isArray(e.secondaryMuscleGroups)
                    ? { secondaryMuscleGroups: e.secondaryMuscleGroups as string[] }
                    : {}),
                  ...(typeof e.equipment === 'string' ? { equipment: e.equipment } : {}),
                  trackingType: (e.trackingType ?? 'reps') as 'reps' | 'time',
                  ...(typeof e.usesLoad === 'boolean' ? { usesLoad: e.usesLoad } : {}),
                  movementPattern: (e.movementPattern ?? '') as string,
                },
              ]
            : [];
        }),
      };
      return {
        routineId: r.id,
        origin,
        ...(origin === 'mine' ? { assignmentId: assignmentOf.get(r.id) ?? r.id } : {}),
        ...(origin === 'otherCoach' && typeof r.p.authorName === 'string'
          ? { authorName: r.p.authorName as string }
          : {}),
        isActive: r.p.isActive === true,
        archived: r.p.archived === true,
        editable: origin === 'mine',
        program,
      };
    });
}

export function followRoutes(deps: Deps): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  const clock = () => (deps.now ?? Date.now)();
  routes.use('/coach/students', requireAuth(deps));
  routes.use('/coach/students/*', requireAuth(deps));
  routes.use('/coach/workouts/*', requireAuth(deps));
  routes.use('/coach/comments/*', requireAuth(deps));

  /** 404 unless the caller has an active link with `:id` (an ex-coach sees nothing). */
  async function gate(c: Ctx): Promise<string | null> {
    const studentId = c.req.param('id') ?? '';
    return studentId !== '' && (await canCoach(c.env.DB, c.var.user.id, studentId))
      ? studentId
      : null;
  }

  // GET /coach/students?since=<ISO>
  routes.get('/coach/students', async (c) => {
    const db = c.env.DB;
    const me = c.var.user.id;
    const sinceRaw = c.req.query('since');
    const since =
      sinceRaw === undefined
        ? new Date(clock() - 7 * 24 * 3600 * 1000).toISOString()
        : Number.isNaN(Date.parse(sinceRaw))
          ? null
          : new Date(sinceRaw).toISOString();
    if (since === null) return fail(c, 400, 'invalid_request');
    const { results } = await db
      .prepare(
        `SELECT l.id AS link_id, l.created_at, l.last_seen_workout_at AS last_seen, u.id AS user_id, ${NAME_SQL('u')} AS name, u.email,
           (SELECT MAX(json_extract(w.payload, '$.startedAt')) FROM sync_rows w
             WHERE w.owner_id = u.id AND w.entity = 'workout' AND w.deleted_at IS NULL) AS last_at,
           (SELECT json_extract(w.payload, '$.name') FROM sync_rows w
             WHERE w.owner_id = u.id AND w.entity = 'workout' AND w.deleted_at IS NULL
             ORDER BY json_extract(w.payload, '$.startedAt') DESC LIMIT 1) AS last_name,
           (SELECT COUNT(*) FROM sync_rows w
             WHERE w.owner_id = u.id AND w.entity = 'workout' AND w.deleted_at IS NULL
               AND json_extract(w.payload, '$.startedAt') >= ?2) AS since_count,
           (SELECT COUNT(*) FROM sync_rows w
             WHERE w.owner_id = u.id AND w.entity = 'workout' AND w.deleted_at IS NULL
               AND (l.last_seen_workout_at IS NULL
                    OR json_extract(w.payload, '$.startedAt') > l.last_seen_workout_at)) AS unseen_count
         FROM coach_links l JOIN users u ON u.id = l.student_id
         WHERE l.coach_id = ?1 AND l.status = 'active' ORDER BY name COLLATE NOCASE, l.created_at`,
      )
      .bind(me, since)
      .all<{
        link_id: string;
        created_at: string;
        user_id: string;
        name: string;
        email: string;
        last_at: string | null;
        last_name: string | null;
        since_count: number;
        last_seen: string | null;
        unseen_count: number;
      }>();
    const programs = await programsOf(db, me);
    const students = results.map((r): CoachStudent => ({
      userId: r.user_id,
      displayName: r.name,
      email: r.email,
      linkId: r.link_id,
      linkedAt: r.created_at,
      ...(r.last_at === null ? {} : { lastWorkoutAt: r.last_at }),
      workoutsSince: r.since_count,
      ...(r.last_name === null ? {} : { lastWorkoutName: r.last_name }),
      ...(r.last_seen === null ? {} : { lastSeenWorkoutAt: r.last_seen }),
      unseenWorkouts: r.unseen_count,
      ...programs.get(r.user_id),
    }));
    return c.json({ students } satisfies CoachStudentsResponse);
  });

  // POST /coach/students/:id/seen — the coach opened a workout; only moves forward.
  routes.post('/coach/students/:id/seen', async (c) => {
    const studentId = await gate(c);
    if (studentId === null) return fail(c, 404, 'not_found');
    const raw = (await readJson(c))?.workoutStartedAt;
    if (typeof raw !== 'string' || Number.isNaN(Date.parse(raw)))
      return fail(c, 400, 'invalid_request');
    const startedAt = new Date(raw).toISOString();
    const me = c.var.user.id;
    await c.env.DB.prepare(
      `UPDATE coach_links SET last_seen_workout_at = ?1
       WHERE coach_id = ?2 AND student_id = ?3 AND status = 'active'
         AND (last_seen_workout_at IS NULL OR last_seen_workout_at < ?1)`,
    )
      .bind(startedAt, me, studentId)
      .run();
    const row = await c.env.DB.prepare(
      `SELECT last_seen_workout_at AS seen FROM coach_links
       WHERE coach_id = ?1 AND student_id = ?2 AND status = 'active'`,
    )
      .bind(me, studentId)
      .first<{ seen: string }>();
    return c.json({ lastSeenWorkoutAt: row?.seen ?? startedAt } satisfies MarkWorkoutSeenResponse);
  });

  // GET /coach/students/:id/workouts?cursor=&limit=
  routes.get('/coach/students/:id/workouts', async (c) => {
    const studentId = await gate(c);
    if (studentId === null) return fail(c, 404, 'not_found');
    const limit = parseLimit(c.req.query('limit'));
    if (limit === null) return fail(c, 400, 'invalid_request');
    const rawCursor = c.req.query('cursor');
    const cursor = rawCursor === undefined ? undefined : decodeCursor(rawCursor);
    if (cursor === null) return fail(c, 400, 'invalid_request');
    const db = c.env.DB;
    const me = c.var.user.id;
    const { results } = await db
      .prepare(
        `SELECT id, json_extract(payload, '$.startedAt') AS started_at,
           json_extract(payload, '$.routineId') AS routine_id,
           json_extract(payload, '$.notes') AS notes
         FROM sync_rows
         WHERE owner_id = ?1 AND entity = 'workout' AND deleted_at IS NULL
           AND (?2 IS NULL OR json_extract(payload, '$.startedAt') < ?2
                OR (json_extract(payload, '$.startedAt') = ?2 AND id < ?3))
         ORDER BY started_at DESC, id DESC LIMIT ?4`,
      )
      .bind(studentId, cursor?.[0] ?? null, cursor?.[1] ?? null, limit + 1)
      .all<WorkoutRef>();
    const page = results.slice(0, limit);
    const ids = page.map((w) => w.id);
    const [digests, comments, authors, assignments] = await Promise.all([
      digestsOf(db, studentId, ids, new Date(clock()).toISOString()),
      commentsOf(db, me, studentId, ids),
      routineAuthors(db, studentId),
      assignmentIds(db, me, studentId),
    ]);
    const workouts: CoachWorkoutItem[] = [];
    for (const w of page) {
      const digest = digests.get(w.id);
      if (!digest) continue;
      const mine = w.routine_id !== null && authors.get(w.routine_id) === me;
      workouts.push({
        digest,
        planDiff: digest.planDiff ?? null,
        outsideProgram: !mine,
        ...(mine && w.routine_id !== null
          ? { assignmentId: assignments.get(w.routine_id) ?? w.routine_id }
          : {}),
        ...(w.notes === null || w.notes === '' ? {} : { notes: w.notes }),
        comments: comments.get(w.id) ?? [],
      });
    }
    const last = page[page.length - 1];
    const hasMore = results.length > limit;
    return c.json({
      workouts,
      ...(hasMore && last ? { cursor: encodeCursor(last.started_at, last.id) } : {}),
      hasMore,
    } satisfies CoachWorkoutsResponse);
  });

  // GET /coach/students/:id/workouts/:workoutId
  routes.get('/coach/students/:id/workouts/:workoutId', async (c) => {
    const studentId = await gate(c);
    if (studentId === null) return fail(c, 404, 'not_found');
    const db = c.env.DB;
    const me = c.var.user.id;
    const workoutId = c.req.param('workoutId');
    const { results } = await db
      .prepare(
        `SELECT ${ROW_COLUMNS} FROM sync_rows
         WHERE owner_id = ? AND deleted_at IS NULL AND workout_id = ? ORDER BY server_seq`,
      )
      .bind(studentId, workoutId)
      .all<StoredRow>();
    const workoutRow = results.find((r) => r.entity === 'workout' && r.id === workoutId);
    if (!workoutRow || workoutRow.payload === null) return fail(c, 404, 'not_found');
    const routineId = (JSON.parse(workoutRow.payload) as { routineId?: string }).routineId;
    const [digests, comments, authors] = await Promise.all([
      digestsOf(db, studentId, [workoutId], new Date(clock()).toISOString()),
      commentsOf(db, me, studentId, [workoutId]),
      routineAuthors(db, studentId),
    ]);
    return c.json({
      changes: results.map(rowToChange),
      planDiff: (digests.get(workoutId)?.planDiff ?? null) as WorkoutPlanDiff | null,
      outsideProgram: !(routineId !== undefined && authors.get(routineId) === me),
      comments: comments.get(workoutId) ?? [],
    } satisfies CoachWorkoutDetailResponse);
  });

  // GET /coach/students/:id/routines
  routes.get('/coach/students/:id/routines', async (c) => {
    const studentId = await gate(c);
    if (studentId === null) return fail(c, 404, 'not_found');
    const db = c.env.DB;
    const me = c.var.user.id;
    const { results } = await db
      .prepare(
        `SELECT entity, id, author_id, payload FROM sync_rows
         WHERE owner_id = ? AND deleted_at IS NULL AND payload IS NOT NULL
           AND entity IN ('routine', 'routineWeek', 'routineDay', 'plannedExercise', 'plannedGroup', 'exercise')`,
      )
      .bind(studentId)
      .all<RawPayloadRow>();
    const routines = buildRoutines(results, me, studentId, await assignmentIds(db, me, studentId));
    return c.json({ routines } satisfies CoachStudentRoutinesResponse);
  });

  // GET /coach/students/:id/exercises
  routes.get('/coach/students/:id/exercises', async (c) => {
    const studentId = await gate(c);
    if (studentId === null) return fail(c, 404, 'not_found');
    const { results } = await c.env.DB.prepare(
      `SELECT id, json_extract(payload, '$.name') AS name, json_extract(payload, '$.notes') AS notes
       FROM sync_rows WHERE owner_id = ? AND entity = 'exercise' AND deleted_at IS NULL
         AND json_extract(payload, '$.archived') IS NOT 1
       ORDER BY name COLLATE NOCASE`,
    )
      .bind(studentId)
      .all<{ id: string; name: string; notes: string | null }>();
    const exercises = results.map((r): CoachStudentExercise => ({
      exerciseId: r.id,
      name: r.name,
      ...(r.notes === null || r.notes === '' ? {} : { notes: r.notes }),
    }));
    return c.json({ exercises } satisfies CoachStudentExercisesResponse);
  });

  /** Every digest of the student (after recomputing the stale ones), oldest first. */
  async function allDigests(db: D1Database, studentId: string): Promise<WorkoutDigest[]> {
    const nowIso = new Date(clock()).toISOString();
    await db
      .prepare(
        `INSERT OR IGNORE INTO workout_digests (owner_id, workout_id, payload, dirty, updated_at, dirty_seq)
         SELECT owner_id, id, NULL, 1, ?2, (SELECT seq FROM users WHERE id = ?1) FROM sync_rows
         WHERE owner_id = ?1 AND entity = 'workout' AND deleted_at IS NULL`,
      )
      .bind(studentId, nowIso)
      .run();
    await recomputeDirty(db, studentId, RECOMPUTE_BUDGET, nowIso);
    const { results } = await db
      .prepare(
        `SELECT payload FROM workout_digests
         WHERE owner_id = ? AND dirty = 0 AND payload IS NOT NULL`,
      )
      .bind(studentId)
      .all<{ payload: string }>();
    return results
      .map((r) => JSON.parse(r.payload) as WorkoutDigest)
      .sort((a, b) => (a.startedAt < b.startedAt ? -1 : a.startedAt > b.startedAt ? 1 : 0));
  }

  // GET /coach/students/:id/records
  routes.get('/coach/students/:id/records', async (c) => {
    const studentId = await gate(c);
    if (studentId === null) return fail(c, 404, 'not_found');
    const records = new Map<string, CoachStudentRecord>();
    for (const d of await allDigests(c.env.DB, studentId)) {
      for (const e of d.exercises) {
        const rec = records.get(e.exerciseId) ?? {
          exerciseId: e.exerciseId,
          maxWeightKg: null,
          maxE1rmKg: null,
        };
        const at = d.startedAt;
        if (e.bests.maxWeightKg > (rec.maxWeightKg?.value ?? 0)) {
          rec.maxWeightKg = { value: e.bests.maxWeightKg, workoutId: d.workoutId, achievedAt: at };
        }
        if (e.bests.maxE1rmKg > (rec.maxE1rmKg?.value ?? 0)) {
          rec.maxE1rmKg = { value: e.bests.maxE1rmKg, workoutId: d.workoutId, achievedAt: at };
        }
        records.set(e.exerciseId, rec);
      }
    }
    return c.json({
      records: [...records.values()].filter((r) => r.maxWeightKg !== null || r.maxE1rmKg !== null),
    } satisfies CoachStudentRecordsResponse);
  });

  // GET /coach/students/:id/progress?exerciseId=
  routes.get('/coach/students/:id/progress', async (c) => {
    const studentId = await gate(c);
    if (studentId === null) return fail(c, 404, 'not_found');
    const exerciseId = c.req.query('exerciseId');
    if (exerciseId === undefined || exerciseId === '') return fail(c, 400, 'invalid_request');
    const points: CoachStudentProgressPoint[] = [];
    for (const d of await allDigests(c.env.DB, studentId)) {
      const sets = d.exercises.filter((e) => e.exerciseId === exerciseId && e.completedSets > 0);
      if (sets.length === 0) continue;
      points.push({
        workoutId: d.workoutId,
        startedAt: d.startedAt,
        maxWeightKg: Math.max(...sets.map((e) => e.bests.maxWeightKg)),
        maxE1rmKg: Math.max(...sets.map((e) => e.bests.maxE1rmKg)),
        volumeKg: sets.reduce((sum, e) => sum + e.volumeKg, 0),
        completedSets: sets.reduce((sum, e) => sum + e.completedSets, 0),
        ...heaviestReps(sets),
      });
    }
    return c.json({ exerciseId, points } satisfies CoachStudentProgressResponse);
  });

  function readText(body: Record<string, unknown> | null): string | null {
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    return text === '' || text.length > COMMENT_MAX_LENGTH ? null : text;
  }

  /** Writes one comment row of the student's account (new stamp and seq, so it syncs down). */
  function writeComment(
    db: D1Database,
    studentId: string,
    coachId: string,
    comment: WorkoutComment | null,
    id: string,
    prevStamp: string | undefined,
    nowMs: number,
    deletedAt: string | null,
  ): D1PreparedStatement[] {
    const stamp = nextHlc(prevStamp, nowMs, undefined, 'server');
    return [
      db.prepare('UPDATE users SET seq = seq + 1 WHERE id = ?').bind(studentId),
      db
        .prepare(
          `INSERT INTO sync_rows (entity, id, owner_id, author_id, payload, updated_at, device_id, deleted_at, server_seq)
           VALUES ('workoutComment', ?1, ?2, ?3, ?4, ?5, 'server', ?6, (SELECT seq FROM users WHERE id = ?2))
           ON CONFLICT (entity, id) DO UPDATE SET payload = excluded.payload,
             updated_at = excluded.updated_at, device_id = 'server', deleted_at = excluded.deleted_at,
             server_seq = excluded.server_seq`,
        )
        .bind(
          id,
          studentId,
          coachId,
          comment === null ? null : JSON.stringify(comment),
          stamp,
          deletedAt,
        ),
    ];
  }

  // POST /coach/workouts/:workoutId/comments
  routes.post('/coach/workouts/:workoutId/comments', async (c) => {
    const db = c.env.DB;
    const me = c.var.user.id;
    const text = readText(await readJson(c));
    if (text === null) return fail(c, 400, 'invalid_request');
    const workout = await db
      .prepare(
        `SELECT w.owner_id FROM sync_rows w JOIN coach_links l
           ON l.student_id = w.owner_id AND l.coach_id = ?1 AND l.status = 'active'
         WHERE w.entity = 'workout' AND w.id = ?2 AND w.deleted_at IS NULL`,
      )
      .bind(me, c.req.param('workoutId'))
      .first<{ owner_id: string }>();
    if (!workout) return fail(c, 404, 'not_found');
    const nowMs = clock();
    const nowIso = new Date(nowMs).toISOString();
    const author = await db
      .prepare(`SELECT ${NAME_SQL('u')} AS name FROM users u WHERE u.id = ?`)
      .bind(me)
      .first<{ name: string }>();
    const id = crypto.randomUUID();
    const comment: WorkoutComment = {
      id,
      workoutId: c.req.param('workoutId'),
      authorId: me,
      authorName: author?.name ?? '',
      text,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await db.batch(writeComment(db, workout.owner_id, me, comment, id, undefined, nowMs, null));
    return c.json({ comment } satisfies CommentResponse, 201);
  });

  /** The caller's own live comment, while the link is active; null otherwise (404). */
  async function ownComment(c: Ctx) {
    const db = c.env.DB;
    const me = c.var.user.id;
    const row = await db
      .prepare(
        `SELECT owner_id, payload, updated_at FROM sync_rows
         WHERE entity = 'workoutComment' AND id = ? AND author_id = ? AND deleted_at IS NULL
           AND payload IS NOT NULL`,
      )
      .bind(c.req.param('id'), me)
      .first<{ owner_id: string; payload: string; updated_at: string }>();
    if (!row || !(await canCoach(db, me, row.owner_id))) return null;
    return { ...row, comment: JSON.parse(row.payload) as WorkoutComment };
  }

  async function editComment(c: Ctx) {
    const text = readText(await readJson(c));
    if (text === null) return fail(c, 400, 'invalid_request');
    const own = await ownComment(c);
    if (!own) return fail(c, 404, 'not_found');
    const nowMs = clock();
    const comment: WorkoutComment = {
      ...own.comment,
      text,
      updatedAt: new Date(nowMs).toISOString(),
    };
    await c.env.DB.batch(
      writeComment(
        c.env.DB,
        own.owner_id,
        c.var.user.id,
        comment,
        comment.id,
        own.updated_at,
        nowMs,
        null,
      ),
    );
    return c.json({ comment } satisfies CommentResponse);
  }
  // PATCH is the contract's verb; PUT is accepted as an alias.
  routes.patch('/coach/comments/:id', editComment);
  routes.put('/coach/comments/:id', editComment);

  // DELETE /coach/comments/:id: a tombstone, so it also disappears from the student's phone.
  routes.delete('/coach/comments/:id', async (c) => {
    const own = await ownComment(c);
    if (!own) return fail(c, 404, 'not_found');
    const nowMs = clock();
    await c.env.DB.batch(
      writeComment(
        c.env.DB,
        own.owner_id,
        c.var.user.id,
        null,
        own.comment.id,
        own.updated_at,
        nowMs,
        new Date(nowMs).toISOString(),
      ),
    );
    return c.body(null, 204);
  });

  return routes;
}

/** routineId → assignment id of what `coachId` assigned to `studentId`. */
async function assignmentIds(
  db: D1Database,
  coachId: string,
  studentId: string,
): Promise<Map<string, string>> {
  const { results } = await db
    .prepare('SELECT id, routine_id FROM program_assignments WHERE coach_id = ? AND student_id = ?')
    .bind(coachId, studentId)
    .all<{ id: string; routine_id: string }>();
  return new Map(results.map((r) => [r.routine_id, r.id]));
}
