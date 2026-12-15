import {
  type AcceptInviteResponse,
  type AuthSession,
  type CoachStudentExercisesResponse,
  type CoachStudentProgressResponse,
  type CoachStudentRecordsResponse,
  type CoachStudentRoutinesResponse,
  type CoachStudentsResponse,
  type CoachWorkoutDetailResponse,
  type CoachWorkoutsResponse,
  type CommentResponse,
  type CreateInviteResponse,
  type SyncPullResponse,
} from '@gym/core';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { makeHarness, START, type Harness } from './helpers';

function account(h: Harness, session: AuthSession) {
  const call = (method: string, path: string, body?: unknown) =>
    h.request(path, {
      method,
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        'Content-Type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const json = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const res = await call(method, path, body);
    expect(res.status).toBeLessThan(300);
    return (await res.json()) as T;
  };
  return { id: session.user.id, call, json };
}
type Account = ReturnType<typeof account>;

async function people(h: Harness, ...names: string[]): Promise<Account[]> {
  const out: Account[] = [];
  for (const name of names) out.push(account(h, await h.login(`${name}@example.com`)));
  return out;
}

async function link(coach: Account, student: Account): Promise<string> {
  const invite = await coach.json<CreateInviteResponse>('POST', '/coach/invites', {});
  const res = await student.call('POST', `/invites/${invite.code}/accept`, { consent: true });
  expect(res.status).toBe(200);
  return ((await res.json()) as AcceptInviteResponse).link.id;
}

const HOUR = 3600_000;
const hoursAfterStart = (i: number) => new Date(START + i * HOUR).toISOString();

interface Seed {
  entity: string;
  id: string;
  owner: string;
  author?: string;
  workoutId?: string;
  payload: Record<string, unknown>;
}

/** Inserts rows straight into the student's account, bumping their seq like a push does. */
async function seed(rows: Seed[]): Promise<void> {
  for (const r of rows) {
    await env.DB.prepare('UPDATE users SET seq = seq + 1 WHERE id = ?').bind(r.owner).run();
    await env.DB.prepare(
      `INSERT INTO sync_rows (entity, id, owner_id, author_id, payload, updated_at, device_id, server_seq, workout_id)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'dev', (SELECT seq FROM users WHERE id = ?3), ?7)`,
    )
      .bind(
        r.entity,
        r.id,
        r.owner,
        r.author ?? r.owner,
        JSON.stringify(r.payload),
        '2026-12-01T00:00:00.000Z#0000@dev',
        r.workoutId ?? null,
      )
      .run();
  }
}

/** Workout `id` of `owner`, started `i` hours after START, with one exercise and two sets. */
function workoutSeed(
  owner: string,
  id: string,
  i: number,
  extra: Record<string, unknown> = {},
  weightKg = 60,
): Seed[] {
  const startedAt = hoursAfterStart(i);
  const row = (entity: string, rowId: string, payload: Record<string, unknown>): Seed => ({
    entity,
    id: rowId,
    owner,
    workoutId: id,
    payload,
  });
  return [
    row('workout', id, {
      id,
      kind: 'free',
      name: `Entreno ${id}`,
      startedAt,
      finishedAt: startedAt,
      ...extra,
    }),
    row('workoutExercise', `${id}-we`, {
      id: `${id}-we`,
      workoutId: id,
      exerciseId: 'ex-1',
      order: 0,
      origin: 'added',
      skipped: false,
      plannedSets: 0,
      plannedReps: '',
      plannedSetReps: [],
    }),
    ...[0, 1].map((k) =>
      row('workoutSet', `${id}-s${k}`, {
        id: `${id}-s${k}`,
        workoutExerciseId: `${id}-we`,
        setIndex: k,
        source: 'added',
        weightKg,
        reps: 8,
        completed: true,
      }),
    ),
  ];
}

const routineSeed = (owner: string, id: string, author: string, extra = {}): Seed[] => [
  {
    entity: 'routine',
    id,
    owner,
    author,
    payload: {
      id,
      name: `Rutina ${id}`,
      isActive: true,
      archived: false,
      authorId: author,
      ...extra,
    },
  },
  {
    entity: 'routineWeek',
    id: `${id}:w1`,
    owner,
    author,
    payload: { id: `${id}:w1`, routineId: id, order: 0 },
  },
  {
    entity: 'routineDay',
    id: `${id}:d1`,
    owner,
    author,
    payload: { id: `${id}:d1`, routineId: id, weekId: `${id}:w1`, name: 'Push', order: 0 },
  },
  {
    entity: 'plannedExercise',
    id: `${id}:p1`,
    owner,
    author,
    payload: {
      id: `${id}:p1`,
      dayId: `${id}:d1`,
      exerciseId: 'ex-1',
      order: 0,
      repsMode: 'same',
      plannedSets: [{ reps: '8', weightKg: 100 }],
    },
  },
];

const exerciseSeed = (owner: string, notes?: string): Seed => ({
  entity: 'exercise',
  id: 'ex-1',
  owner,
  payload: {
    id: 'ex-1',
    name: 'Press banca',
    muscleGroup: 'chest',
    trackingType: 'reps',
    usesLoad: true,
    movementPattern: 'push',
    ...(notes ? { notes } : {}),
  },
});

async function pull(student: Account, since = 0) {
  return student.json<SyncPullResponse>('GET', `/sync/pull?since=${since}`);
}

describe('permissions', () => {
  it('answers 404 to anybody without an active link', async () => {
    const h = makeHarness();
    const [coach, other, student, ended] = await people(h, 'coach', 'other', 'student', 'ended');
    await link(coach!, student!);
    const endedLink = await link(other!, ended!);
    await seed(workoutSeed(student!.id, 'w1', 1));
    await seed(workoutSeed(ended!.id, 'w2', 1));
    expect((await ended!.call('DELETE', `/links/${endedLink}`)).status).toBe(204);

    const paths = (id: string, workoutId: string) => [
      `/coach/students/${id}/workouts`,
      `/coach/students/${id}/workouts/${workoutId}`,
      `/coach/students/${id}/routines`,
      `/coach/students/${id}/exercises`,
      `/coach/students/${id}/records`,
      `/coach/students/${id}/progress?exerciseId=ex-1`,
    ];
    // Another coach's student, a stranger, an ended link and a made-up id.
    for (const { who, p } of [
      ...paths(student!.id, 'w1').map((p) => ({ who: other!, p })),
      ...paths(ended!.id, 'w2').map((p) => ({ who: other!, p })),
      ...paths('nobody', 'w1').map((p) => ({ who: coach!, p })),
      // The student calling the coach endpoints on the coach or on themselves.
      ...paths(coach!.id, 'w1').map((p) => ({ who: student!, p })),
      ...paths(student!.id, 'w1').map((p) => ({ who: student!, p })),
    ]) {
      expect((await who.call('GET', p)).status, p).toBe(404);
    }
    // The active coach does get in.
    for (const path of paths(student!.id, 'w1')) {
      expect((await coach!.call('GET', path)).status, path).toBe(200);
    }
    expect((await student!.json<CoachStudentsResponse>('GET', '/coach/students')).students).toEqual(
      [],
    );
  });

  it('needs a login', async () => {
    const h = makeHarness();
    expect((await h.request('/coach/students')).status).toBe(401);
    expect((await h.request('/coach/students/x/workouts')).status).toBe(401);
    expect(
      (await h.request('/coach/workouts/w/comments', { method: 'POST', body: '{}' })).status,
    ).toBe(401);
  });

  it('cannot comment on a workout of somebody else, or of an ex-student', async () => {
    const h = makeHarness();
    const [coach, other, student] = await people(h, 'coach', 'other', 'student');
    const linkId = await link(coach!, student!);
    await seed(workoutSeed(student!.id, 'w1', 1));
    const post = (who: Account) =>
      who.call('POST', '/coach/workouts/w1/comments', { text: 'Bien' });
    expect((await post(other!)).status).toBe(404);
    expect((await post(student!)).status).toBe(404);
    expect((await post(coach!)).status).toBe(201);
    expect((await student!.call('DELETE', `/links/${linkId}`)).status).toBe(204);
    expect((await post(coach!)).status).toBe(404);
  });
});

describe('students', () => {
  it('lists the active students with their last workout and the ones since the week start', async () => {
    const h = makeHarness();
    const [coach, ana, bea, ex] = await people(h, 'coach', 'ana', 'bea', 'ex');
    await link(coach!, ana!);
    await link(coach!, bea!);
    const exLink = await link(coach!, ex!);
    await ex!.call('DELETE', `/links/${exLink}`);
    await seed([...workoutSeed(ana!.id, 'a1', 1), ...workoutSeed(ana!.id, 'a2', 30)]);
    const { students } = await coach!.json<CoachStudentsResponse>(
      'GET',
      `/coach/students?since=${encodeURIComponent(hoursAfterStart(10))}`,
    );
    expect(students.map((s) => s.displayName)).toEqual(['ana', 'bea']);
    expect(students[0]).toMatchObject({
      userId: ana!.id,
      email: 'ana@example.com',
      lastWorkoutAt: hoursAfterStart(30),
      workoutsSince: 1,
    });
    expect(students[1]!.workoutsSince).toBe(0);
    expect(students[1]!.lastWorkoutAt).toBeUndefined();
    expect((await coach!.call('GET', '/coach/students?since=nope')).status).toBe(400);
  });

  it('gives the last workout name and the coach program of each student in one call', async () => {
    const h = makeHarness();
    const [coach, other, ana, bea] = await people(h, 'coach', 'other', 'ana', 'bea');
    await link(coach!, ana!);
    await link(coach!, bea!);
    await link(other!, ana!);
    await seed([
      ...workoutSeed(ana!.id, 'a1', 1),
      ...workoutSeed(ana!.id, 'a2', 5),
      ...routineSeed(ana!.id, 'r-mine', coach!.id),
      {
        entity: 'routineDay',
        id: 'r-mine:d2',
        owner: ana!.id,
        author: coach!.id,
        payload: {
          id: 'r-mine:d2',
          routineId: 'r-mine',
          weekId: 'r-mine:w1',
          name: 'Pull',
          order: 1,
        },
      },
      // Another coach's program and the student's own never count for this coach.
      ...routineSeed(ana!.id, 'r-other', other!.id),
      ...routineSeed(bea!.id, 'r-own', bea!.id),
      ...routineSeed(bea!.id, 'r-old', coach!.id, { isActive: false }),
    ]);
    const { students } = await coach!.json<CoachStudentsResponse>('GET', '/coach/students');
    expect(students[0]).toMatchObject({
      displayName: 'ana',
      lastWorkoutName: 'Entreno a2',
      programName: 'Rutina r-mine',
      weeklyTarget: 2,
    });
    expect(students[1]!.lastWorkoutName).toBeUndefined();
    expect(students[1]!.programName).toBeUndefined();
    expect(students[1]!.weeklyTarget).toBeUndefined();
  });
});

describe('workouts', () => {
  it('pages newest first and marks the ones outside the coach program', async () => {
    const h = makeHarness();
    const [coach, other, student] = await people(h, 'coach', 'other', 'student');
    await link(coach!, student!);
    await link(other!, student!);
    await seed([
      ...routineSeed(student!.id, 'r-mine', coach!.id),
      ...routineSeed(student!.id, 'r-other', other!.id),
      ...routineSeed(student!.id, 'r-own', student!.id),
      ...workoutSeed(student!.id, 'w1', 1, {
        kind: 'routine',
        routineId: 'r-mine',
        dayId: 'r-mine:d1',
      }),
      ...workoutSeed(student!.id, 'w2', 2, { kind: 'routine', routineId: 'r-other' }),
      ...workoutSeed(student!.id, 'w3', 3, { kind: 'routine', routineId: 'r-own' }),
      ...workoutSeed(student!.id, 'w4', 4, { notes: 'Dolor de hombro' }),
      ...workoutSeed(student!.id, 'w5', 5),
    ]);
    const first = await coach!.json<CoachWorkoutsResponse>(
      'GET',
      `/coach/students/${student!.id}/workouts?limit=2`,
    );
    expect(first.workouts.map((w) => w.digest.workoutId)).toEqual(['w5', 'w4']);
    expect(first.hasMore).toBe(true);
    expect(first.workouts[1]).toMatchObject({ outsideProgram: true, notes: 'Dolor de hombro' });
    expect(first.workouts[1]!.planDiff).toBeNull();
    const second = await coach!.json<CoachWorkoutsResponse>(
      'GET',
      `/coach/students/${student!.id}/workouts?limit=2&cursor=${encodeURIComponent(first.cursor!)}`,
    );
    expect(second.workouts.map((w) => w.digest.workoutId)).toEqual(['w3', 'w2']);
    expect(second.hasMore).toBe(true);
    const third = await coach!.json<CoachWorkoutsResponse>(
      'GET',
      `/coach/students/${student!.id}/workouts?limit=2&cursor=${encodeURIComponent(second.cursor!)}`,
    );
    expect(third.hasMore).toBe(false);
    expect(third.cursor).toBeUndefined();
    expect(third.workouts.map((w) => w.digest.workoutId)).toEqual(['w1']);
    expect(third.workouts[0]).toMatchObject({ outsideProgram: false, assignmentId: 'r-mine' });
    expect(
      second.workouts.map((w) => [w.digest.workoutId, w.outsideProgram, w.assignmentId]),
    ).toEqual([
      ['w3', true, undefined],
      ['w2', true, undefined],
    ]);
    // The other coach sees the same workouts, with the marks from its own point of view.
    const theirs = await other!.json<CoachWorkoutsResponse>(
      'GET',
      `/coach/students/${student!.id}/workouts`,
    );
    expect(theirs.workouts.map((w) => [w.digest.workoutId, w.outsideProgram])).toEqual([
      ['w5', true],
      ['w4', true],
      ['w3', true],
      ['w2', false],
      ['w1', true],
    ]);
  });

  it('reports a changed load against the weight the coach planned', async () => {
    const h = makeHarness();
    const [coach, student] = await people(h, 'coach', 'student');
    await link(coach!, student!);
    const rows = workoutSeed(student!.id, 'w1', 1, {
      kind: 'routine',
      routineId: 'r1',
      dayId: 'r1:d1',
      planSnapshot: [{ plannedExerciseId: 'r1:p1', exerciseId: 'ex-1', order: 0, sets: 1 }],
    });
    for (const r of rows) {
      if (r.entity === 'workoutExercise') {
        r.payload.plannedExerciseId = 'r1:p1';
        r.payload.origin = 'planned';
        r.payload.plannedSets = 1;
      }
    }
    await seed([exerciseSeed(student!.id), ...routineSeed(student!.id, 'r1', coach!.id), ...rows]);
    const { workouts } = await coach!.json<CoachWorkoutsResponse>(
      'GET',
      `/coach/students/${student!.id}/workouts`,
    );
    expect(workouts[0]!.planDiff?.sets[0]?.weightChanged).toEqual([
      { setIndex: 0, planned: '100', done: '60' },
    ]);
    expect(workouts[0]!.planDiff?.asPlanned).toBe(false);
  });

  it('rejects a bad limit or cursor', async () => {
    const h = makeHarness();
    const [coach, student] = await people(h, 'coach', 'student');
    await link(coach!, student!);
    for (const q of ['limit=0', 'limit=51', 'limit=x', 'cursor=%25%25']) {
      expect(
        (await coach!.call('GET', `/coach/students/${student!.id}/workouts?${q}`)).status,
        q,
      ).toBe(400);
    }
  });

  it('gives the rows of one workout', async () => {
    const h = makeHarness();
    const [coach, student] = await people(h, 'coach', 'student');
    await link(coach!, student!);
    await seed([
      ...routineSeed(student!.id, 'r1', coach!.id),
      ...workoutSeed(student!.id, 'w1', 1, { kind: 'routine', routineId: 'r1' }),
    ]);
    const detail = await coach!.json<CoachWorkoutDetailResponse>(
      'GET',
      `/coach/students/${student!.id}/workouts/w1`,
    );
    expect(detail.changes.map((c) => c.entity).sort()).toEqual([
      'workout',
      'workoutExercise',
      'workoutSet',
      'workoutSet',
    ]);
    expect(detail.outsideProgram).toBe(false);
    expect(detail.comments).toEqual([]);
    expect((await coach!.call('GET', `/coach/students/${student!.id}/workouts/nope`)).status).toBe(
      404,
    );
  });
});

describe('routines, exercises, records and progress', () => {
  it('tells where each routine comes from and who can edit it', async () => {
    const h = makeHarness();
    const [coach, other, student] = await people(h, 'coach', 'other', 'student');
    await link(coach!, student!);
    await seed([
      exerciseSeed(student!.id, 'Codos pegados'),
      ...routineSeed(student!.id, 'r-mine', coach!.id),
      ...routineSeed(student!.id, 'r-other', other!.id, { authorName: 'Otro' }),
      ...routineSeed(student!.id, 'r-own', student!.id),
    ]);
    const { routines } = await coach!.json<CoachStudentRoutinesResponse>(
      'GET',
      `/coach/students/${student!.id}/routines`,
    );
    const by = Object.fromEntries(routines.map((r) => [r.routineId, r]));
    expect(by['r-mine']).toMatchObject({ origin: 'mine', editable: true, assignmentId: 'r-mine' });
    expect(by['r-other']).toMatchObject({
      origin: 'otherCoach',
      editable: false,
      authorName: 'Otro',
    });
    expect(by['r-own']).toMatchObject({ origin: 'student', editable: false });
    expect(by['r-mine']!.program.weeks[0]!.days[0]).toMatchObject({
      name: 'Push',
      exercises: [{ exerciseId: 'ex-1', plannedSets: [{ reps: '8', weightKg: 100 }] }],
    });
    expect(by['r-mine']!.program.exercises.map((e) => e.name)).toEqual(['Press banca']);

    const { exercises } = await coach!.json<CoachStudentExercisesResponse>(
      'GET',
      `/coach/students/${student!.id}/exercises`,
    );
    expect(exercises).toEqual([
      { exerciseId: 'ex-1', name: 'Press banca', notes: 'Codos pegados' },
    ]);
  });

  it('computes records and progress from the digests', async () => {
    const h = makeHarness();
    const [coach, student] = await people(h, 'coach', 'student');
    await link(coach!, student!);
    await seed([
      exerciseSeed(student!.id),
      ...workoutSeed(student!.id, 'w1', 1, {}, 60),
      ...workoutSeed(student!.id, 'w2', 2, {}, 80),
      ...workoutSeed(student!.id, 'w3', 3, {}, 70),
    ]);
    const records = await coach!.json<CoachStudentRecordsResponse>(
      'GET',
      `/coach/students/${student!.id}/records`,
    );
    expect(records.records).toHaveLength(1);
    expect(records.records[0]).toMatchObject({
      exerciseId: 'ex-1',
      maxWeightKg: { value: 80, workoutId: 'w2' },
    });
    const progress = await coach!.json<CoachStudentProgressResponse>(
      'GET',
      `/coach/students/${student!.id}/progress?exerciseId=ex-1`,
    );
    expect(progress.points.map((p) => [p.workoutId, p.maxWeightKg])).toEqual([
      ['w1', 60],
      ['w2', 80],
      ['w3', 70],
    ]);
    expect(progress.points.map((p) => p.bestSetReps)).toEqual([8, 8, 8]);
    expect((await coach!.call('GET', `/coach/students/${student!.id}/progress`)).status).toBe(400);
  });
});

describe('comments', () => {
  it('syncs down to the student, can be edited and deleted', async () => {
    const h = makeHarness();
    const [coach, student] = await people(h, 'coach', 'student');
    await link(coach!, student!);
    await seed(workoutSeed(student!.id, 'w1', 1));
    const before = (await pull(student!)).nextSince;

    expect((await coach!.call('POST', '/coach/workouts/w1/comments', { text: '   ' })).status).toBe(
      400,
    );
    expect(
      (await coach!.call('POST', '/coach/workouts/w1/comments', { text: 'x'.repeat(1001) })).status,
    ).toBe(400);
    const created = await coach!.json<CommentResponse>('POST', '/coach/workouts/w1/comments', {
      text: '  Muy bien  ',
    });
    expect(created.comment).toMatchObject({
      workoutId: 'w1',
      authorId: coach!.id,
      authorName: 'coach',
      text: 'Muy bien',
    });

    const afterCreate = await pull(student!, before);
    expect(afterCreate.changes).toHaveLength(1);
    expect(afterCreate.changes[0]).toMatchObject({
      entity: 'workoutComment',
      id: created.comment.id,
      deletedAt: null,
      payload: { text: 'Muy bien', authorId: coach!.id },
    });

    const edited = await coach!.json<CommentResponse>(
      'PATCH',
      `/coach/comments/${created.comment.id}`,
      {
        text: 'Excelente',
      },
    );
    expect(edited.comment).toMatchObject({ id: created.comment.id, text: 'Excelente' });
    const afterEdit = await pull(student!, afterCreate.nextSince);
    expect(afterEdit.changes[0]).toMatchObject({ payload: { text: 'Excelente' } });
    expect(afterEdit.changes[0]!.updatedAt > afterCreate.changes[0]!.updatedAt).toBe(true);
    expect(
      (await coach!.call('PUT', `/coach/comments/${created.comment.id}`, { text: 'Con PUT' }))
        .status,
    ).toBe(200);

    const detail = await coach!.json<CoachWorkoutDetailResponse>(
      'GET',
      `/coach/students/${student!.id}/workouts/w1`,
    );
    expect(detail.comments.map((c) => c.text)).toEqual(['Con PUT']);

    const mark = await pull(student!, afterEdit.nextSince);
    expect((await coach!.call('DELETE', `/coach/comments/${created.comment.id}`)).status).toBe(204);
    const afterDelete = await pull(student!, mark.nextSince);
    expect(afterDelete.changes[0]).toMatchObject({
      entity: 'workoutComment',
      id: created.comment.id,
      payload: null,
    });
    expect(afterDelete.changes[0]!.deletedAt).not.toBeNull();
    expect((await coach!.call('DELETE', `/coach/comments/${created.comment.id}`)).status).toBe(404);
  });

  it('shows each coach only their own comments, and nobody edits another one', async () => {
    const h = makeHarness();
    const [lucia, juan, student] = await people(h, 'lucia', 'juan', 'student');
    await link(lucia!, student!);
    await link(juan!, student!);
    await seed(workoutSeed(student!.id, 'w1', 1));
    const mine = await lucia!.json<CommentResponse>('POST', '/coach/workouts/w1/comments', {
      text: 'De Lucía',
    });
    await juan!.json<CommentResponse>('POST', '/coach/workouts/w1/comments', { text: 'De Juan' });

    const texts = async (who: Account) =>
      (
        await who.json<CoachWorkoutsResponse>('GET', `/coach/students/${student!.id}/workouts`)
      ).workouts[0]!.comments.map((c) => c.text);
    expect(await texts(lucia!)).toEqual(['De Lucía']);
    expect(await texts(juan!)).toEqual(['De Juan']);
    const detail = await juan!.json<CoachWorkoutDetailResponse>(
      'GET',
      `/coach/students/${student!.id}/workouts/w1`,
    );
    expect(detail.comments.map((c) => c.text)).toEqual(['De Juan']);

    expect(
      (await juan!.call('PATCH', `/coach/comments/${mine.comment.id}`, { text: 'x' })).status,
    ).toBe(404);
    expect((await juan!.call('DELETE', `/coach/comments/${mine.comment.id}`)).status).toBe(404);
    // The student sees both on their phone.
    const comments = (await pull(student!)).changes.filter((c) => c.entity === 'workoutComment');
    expect(comments).toHaveLength(2);
  });

  it('disappears for the coach when the link is cut', async () => {
    const h = makeHarness();
    const [coach, student] = await people(h, 'coach', 'student');
    const linkId = await link(coach!, student!);
    await seed(workoutSeed(student!.id, 'w1', 1));
    const created = await coach!.json<CommentResponse>('POST', '/coach/workouts/w1/comments', {
      text: 'Hola',
    });
    const before = (await pull(student!)).nextSince;
    expect((await coach!.call('DELETE', `/links/${linkId}`)).status).toBe(204);
    const changes = (await pull(student!, before)).changes.filter(
      (c) => c.entity === 'workoutComment',
    );
    expect(changes).toMatchObject([{ id: created.comment.id, payload: null }]);
    expect(changes[0]!.deletedAt).not.toBeNull();
    expect(
      (await coach!.call('PATCH', `/coach/comments/${created.comment.id}`, { text: 'x' })).status,
    ).toBe(404);
    expect((await coach!.call('GET', `/coach/students/${student!.id}/workouts`)).status).toBe(404);
  });
});

describe('seen workouts (panel W2)', () => {
  const seen = (coach: Account, studentId: string, at: unknown) =>
    coach.call('POST', `/coach/students/${studentId}/seen`, { workoutStartedAt: at });
  const row = async (coach: Account, studentId: string) =>
    (await coach.json<CoachStudentsResponse>('GET', '/coach/students')).students.find(
      (s) => s.userId === studentId,
    )!;

  it('counts every live workout while none was opened, then only the newer ones', async () => {
    const h = makeHarness();
    const [coach, ana, bea] = await people(h, 'coach', 'ana', 'bea');
    await link(coach!, ana!);
    await link(coach!, bea!);
    await seed([
      ...workoutSeed(ana!.id, 'a1', 1),
      ...workoutSeed(ana!.id, 'a2', 5),
      ...workoutSeed(ana!.id, 'a3', 9),
    ]);
    expect(await row(coach!, ana!.id)).toMatchObject({ unseenWorkouts: 3 });
    expect((await row(coach!, ana!.id)).lastSeenWorkoutAt).toBeUndefined();
    expect(await row(coach!, bea!.id)).toMatchObject({ unseenWorkouts: 0 });

    const res = await seen(coach!, ana!.id, hoursAfterStart(5));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ lastSeenWorkoutAt: hoursAfterStart(5) });
    expect(await row(coach!, ana!.id)).toMatchObject({
      lastSeenWorkoutAt: hoursAfterStart(5),
      unseenWorkouts: 1,
    });
    // Opening the newest one clears the count.
    await seen(coach!, ana!.id, hoursAfterStart(9));
    expect(await row(coach!, ana!.id)).toMatchObject({ unseenWorkouts: 0 });
  });

  it('only moves forward and answers with the stored value', async () => {
    const h = makeHarness();
    const [coach, ana] = await people(h, 'coach', 'ana');
    await link(coach!, ana!);
    await seen(coach!, ana!.id, hoursAfterStart(8));
    const older = await seen(coach!, ana!.id, hoursAfterStart(2));
    expect(older.status).toBe(200);
    expect(await older.json()).toEqual({ lastSeenWorkoutAt: hoursAfterStart(8) });
    // A different spelling of the same instant is normalized.
    const same = await seen(coach!, ana!.id, new Date(START + 8 * HOUR).toUTCString());
    expect(await same.json()).toEqual({ lastSeenWorkoutAt: hoursAfterStart(8) });
  });

  it('does not count deleted workouts, and a workout deleted later leaves the count', async () => {
    const h = makeHarness();
    const [coach, ana] = await people(h, 'coach', 'ana');
    await link(coach!, ana!);
    await seed([...workoutSeed(ana!.id, 'a1', 1), ...workoutSeed(ana!.id, 'a2', 2)]);
    expect((await row(coach!, ana!.id)).unseenWorkouts).toBe(2);
    await env.DB.prepare(
      `UPDATE sync_rows SET deleted_at = '2026-12-02T00:00:00.000Z' WHERE entity = 'workout' AND id = 'a2'`,
    ).run();
    expect((await row(coach!, ana!.id)).unseenWorkouts).toBe(1);
  });

  it('is per coach: another coach of the same student keeps their own mark', async () => {
    const h = makeHarness();
    const [coach, other, ana] = await people(h, 'coach', 'other', 'ana');
    await link(coach!, ana!);
    await link(other!, ana!);
    await seed(workoutSeed(ana!.id, 'a1', 1));
    await seen(coach!, ana!.id, hoursAfterStart(1));
    expect((await row(coach!, ana!.id)).unseenWorkouts).toBe(0);
    expect((await row(other!, ana!.id)).unseenWorkouts).toBe(1);
  });

  it('needs an active link: 404 for strangers, other coaches students and a cut link; 400 for a bad date', async () => {
    const h = makeHarness();
    const [coach, stranger, ana, bea] = await people(h, 'coach', 'stranger', 'ana', 'bea');
    const anaLink = await link(coach!, ana!);
    await link(stranger!, bea!);
    expect((await seen(stranger!, ana!.id, hoursAfterStart(1))).status).toBe(404);
    expect((await seen(coach!, bea!.id, hoursAfterStart(1))).status).toBe(404);
    expect((await seen(coach!, 'nobody', hoursAfterStart(1))).status).toBe(404);
    // The student is not a coach of themselves.
    expect((await seen(ana!, ana!.id, hoursAfterStart(1))).status).toBe(404);
    expect((await seen(coach!, ana!.id, 'nope')).status).toBe(400);
    expect((await seen(coach!, ana!.id, 12)).status).toBe(400);
    expect((await seen(coach!, ana!.id, undefined)).status).toBe(400);
    expect((await h.request(`/coach/students/${ana!.id}/seen`, { method: 'POST' })).status).toBe(
      401,
    );

    await seen(coach!, ana!.id, hoursAfterStart(3));
    expect((await ana!.call('DELETE', `/links/${anaLink}`)).status).toBe(204);
    expect((await seen(coach!, ana!.id, hoursAfterStart(4))).status).toBe(404);
  });

  it('drops the mark when the link is cut: a new link starts from nothing', async () => {
    const h = makeHarness();
    const [coach, ana] = await people(h, 'coach', 'ana');
    const first = await link(coach!, ana!);
    await seed(workoutSeed(ana!.id, 'a1', 1));
    await seen(coach!, ana!.id, hoursAfterStart(1));
    await ana!.call('DELETE', `/links/${first}`);
    const kept = await env.DB.prepare(
      'SELECT last_seen_workout_at AS seen FROM coach_links WHERE id = ?',
    )
      .bind(first)
      .first<{ seen: string | null }>();
    expect(kept?.seen).toBeNull();
    await link(coach!, ana!);
    const again = await row(coach!, ana!.id);
    expect(again.lastSeenWorkoutAt).toBeUndefined();
    expect(again.unseenWorkouts).toBe(1);
  });
});
