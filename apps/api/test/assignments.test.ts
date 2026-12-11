import {
  type AcceptInviteResponse,
  type AssignProgramResponse,
  type AssignmentDetailResponse,
  type AssignmentsResponse,
  type AuthSession,
  type CreateInviteResponse,
  type ProgramDoc,
  type SyncChange,
  type SyncPulledChange,
  type SyncPullResponse,
  type SyncPushResponse,
} from '@gym/core';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { makeHarness, START, type Harness } from './helpers';

interface Account {
  id: string;
  call(method: string, path: string, body?: unknown): Promise<Response>;
  pull(since?: number): Promise<SyncPulledChange[]>;
  push(changes: SyncChange[]): Promise<SyncPushResponse['results']>;
  link(student: Account): Promise<string>;
  assign(studentIds: string[], program?: ProgramDoc, extra?: object): Promise<Response>;
}

function account(h: Harness, session: AuthSession): Account {
  const call = (method: string, path: string, body?: unknown) =>
    h.request(path, {
      method,
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        'Content-Type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  return {
    id: session.user.id,
    call,
    async pull(since = 0): Promise<SyncPulledChange[]> {
      const res = await call('GET', `/sync/pull?since=${since}`);
      return ((await res.json()) as SyncPullResponse).changes;
    },
    async push(changes: SyncChange[]): Promise<SyncPushResponse['results']> {
      const res = await call('POST', '/sync/push', { deviceId: 'phone', changes });
      expect(res.status).toBe(200);
      return ((await res.json()) as SyncPushResponse).results;
    },
    async link(student: Account): Promise<string> {
      const invite = (await (
        await call('POST', '/coach/invites', {})
      ).json()) as CreateInviteResponse;
      const res = await student.call('POST', `/invites/${invite.code}/accept`, { consent: true });
      expect(res.status).toBe(200);
      return ((await res.json()) as AcceptInviteResponse).link.id;
    },
    async assign(studentIds: string[], program: ProgramDoc = PROGRAM(), extra = {}) {
      return call('POST', '/coach/assignments', { studentIds, program, ...extra });
    },
  };
}

async function people(h: Harness, ...names: string[]): Promise<Account[]> {
  const out: Account[] = [];
  for (const name of names) out.push(account(h, await h.login(`${name}@example.com`)));
  return out;
}

const PROGRAM = (name = 'PPL'): ProgramDoc => ({
  name,
  exercises: [
    {
      id: 'e1',
      name: 'Press de Lucía',
      muscleGroup: 'chest',
      trackingType: 'reps',
      movementPattern: 'push_upper',
    },
  ],
  weeks: [
    {
      id: 'w1',
      days: [
        {
          id: 'd1',
          name: 'Push',
          groups: [{ id: 'g1', restBetweenExercisesSeconds: 60, restBetweenRoundsSeconds: 180 }],
          exercises: [
            {
              id: 'p1',
              exerciseId: 'seed-squat',
              groupId: 'g1',
              repsMode: 'same',
              plannedSets: [{ reps: '5' }, { reps: '5' }],
            },
            {
              id: 'p2',
              exerciseId: 'e1',
              groupId: 'g1',
              repsMode: 'same',
              plannedSets: [{ reps: '8-10' }],
            },
            {
              id: 'p3',
              exerciseId: 'seed-row',
              repsMode: 'perSet',
              plannedSets: [{ reps: '8' }, { reps: '10', weightKg: 40 }],
              restSeconds: 90,
            },
          ],
        },
        { id: 'd2', name: 'Pull', groups: [], exercises: [] },
      ],
    },
    { id: 'w2', name: 'Descarga', days: [{ id: 'd3', name: 'Full', groups: [], exercises: [] }] },
  ],
});

const stamp = (seconds: number, counter = 0) =>
  `${new Date(START + seconds * 1000).toISOString()}#${String(counter).padStart(4, '0')}@phone`;

async function assigned(coach: Account, studentIds: string[], program?: ProgramDoc) {
  const res = await coach.assign(studentIds, program);
  expect(res.status).toBe(201);
  return ((await res.json()) as AssignProgramResponse).assignments;
}

async function rowsOf(owner: string, where = '1 = 1') {
  const { results } = await env.DB.prepare(
    `SELECT entity, id, author_id, payload, updated_at, deleted_at, server_seq FROM sync_rows
     WHERE owner_id = ? AND ${where} ORDER BY server_seq`,
  )
    .bind(owner)
    .all<{
      entity: string;
      id: string;
      author_id: string | null;
      payload: string | null;
      updated_at: string;
      deleted_at: string | null;
      server_seq: number;
    }>();
  return results;
}

const payloadOf = (changes: SyncPulledChange[], id: string) =>
  changes.find((c) => c.id === id)?.payload as Record<string, unknown> | null | undefined;

describe('assigning a program', () => {
  it('gives each of three students an independent copy with server-built ids', async () => {
    const h = makeHarness();
    const [coach, s1, s2, s3] = await people(h, 'coach', 's1', 's2', 's3');
    await coach!.call('PUT', '/me/profile', { displayName: 'Lucía' });
    for (const s of [s1!, s2!, s3!]) await coach!.link(s);

    const res = await coach!.assign([s1!.id, s2!.id, s3!.id], PROGRAM(), {
      sourceRoutineId: 'template-1',
      startWeek: 1,
    });
    expect(res.status).toBe(201);
    const { assignments } = (await res.json()) as AssignProgramResponse;
    expect(assignments).toHaveLength(3);
    expect(new Set(assignments.map((a) => a.id)).size).toBe(3);
    expect(assignments[0]).toMatchObject({
      studentId: s1!.id,
      routineId: assignments[0]!.id,
      sourceRoutineId: 'template-1',
      startWeek: 1,
      name: 'PPL',
      version: 1,
    });

    for (const [i, student] of [s1!, s2!, s3!].entries()) {
      const a = assignments[i]!;
      const changes = await student.pull();
      expect(changes.map((c) => c.serverSeq)).toEqual(changes.map((_, k) => k + 1));
      const routine = payloadOf(changes, a.id)!;
      expect(routine).toMatchObject({
        id: a.id,
        name: 'PPL',
        isActive: false,
        archived: false,
        authorId: coach!.id,
        authorName: 'Lucía',
        ownerId: student.id,
        createdBy: coach!.id,
      });
      const ids = changes.map((c) => c.id).sort();
      expect(ids).toEqual(
        [
          a.id,
          `${a.id}:w1`,
          `${a.id}:w2`,
          `${a.id}:d1`,
          `${a.id}:d2`,
          `${a.id}:d3`,
          `${a.id}:g1`,
          `${a.id}:p1`,
          `${a.id}:p2`,
          `${a.id}:p3`,
          `cx:${student.id}:${coach!.id}:e1`,
        ].sort(),
      );
      expect(payloadOf(changes, `${a.id}:p1`)).toMatchObject({
        exerciseId: 'seed-squat',
        groupId: `${a.id}:g1`,
        dayId: `${a.id}:d1`,
        order: 0,
      });
      expect(payloadOf(changes, `${a.id}:p2`)).toMatchObject({
        exerciseId: `cx:${student.id}:${coach!.id}:e1`,
        order: 1,
      });
      expect(payloadOf(changes, `${a.id}:p3`)?.plannedSets).toEqual([
        { reps: '8' },
        { reps: '10', weightKg: 40 },
      ]);
      expect(payloadOf(changes, `${a.id}:d3`)).toMatchObject({ weekId: `${a.id}:w2`, order: 2 });
      expect(payloadOf(changes, `cx:${student.id}:${coach!.id}:e1`)).toMatchObject({
        name: 'Press de Lucía',
        isCustom: true,
        authorId: coach!.id,
        ownerId: student.id,
      });
      const stored = await rowsOf(student.id);
      for (const r of stored) {
        expect(r.author_id).toBe(coach!.id);
        expect(r.updated_at).toBe(`${new Date(START).toISOString()}#0000@coach:${coach!.id}`);
      }
      // The student's counter was reserved: the next own push continues after it.
      const u = await env.DB.prepare('SELECT seq FROM users WHERE id = ?')
        .bind(student.id)
        .first<{ seq: number }>();
      expect(u?.seq).toBe(changes.length);
    }

    const list = (await (
      await coach!.call('GET', `/coach/students/${s2!.id}/assignments`)
    ).json()) as AssignmentsResponse;
    expect(list.assignments.map((a) => a.id)).toEqual([assignments[1]!.id]);

    const detail = (await (
      await coach!.call('GET', `/coach/assignments/${assignments[0]!.id}`)
    ).json()) as AssignmentDetailResponse;
    const a0 = assignments[0]!.id;
    expect(detail.program.name).toBe('PPL');
    expect(detail.program.weeks.map((w) => w.id)).toEqual([`${a0}:w1`, `${a0}:w2`]);
    expect(detail.program.weeks[0]!.days[0]!.exercises.map((e) => e.exerciseId)).toEqual([
      'seed-squat',
      'e1',
      'seed-row',
    ]);
    expect(detail.program.exercises.map((e) => e.id)).toEqual(['e1']);
    expect(detail.program.weeks[1]!.name).toBe('Descarga');
  });

  it('reuses the coach exercise copy of a second program and updates it when it changed', async () => {
    const h = makeHarness();
    const [coach, student] = await people(h, 'coach', 'student');
    await coach!.link(student!);
    await assigned(coach!, [student!.id]);
    const before = await student!.pull();
    await assigned(coach!, [student!.id], PROGRAM('Otro'));
    const exerciseId = `cx:${student!.id}:${coach!.id}:e1`;
    const afterSame = await student!.pull(before.length);
    expect(afterSame.some((c) => c.id === exerciseId)).toBe(false);

    const changed = PROGRAM('Tercero');
    changed.exercises[0]!.name = 'Press renombrado';
    await assigned(coach!, [student!.id], changed);
    const afterChange = await student!.pull(before.length + afterSame.length);
    expect(payloadOf(afterChange, exerciseId)).toMatchObject({ name: 'Press renombrado' });
  });

  it('fails the whole call with 404 when any student has no active link, writing nothing', async () => {
    const h = makeHarness();
    const [coach, s1, stranger] = await people(h, 'coach', 's1', 'stranger');
    await coach!.link(s1!);
    const res = await coach!.assign([s1!.id, stranger!.id]);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
    expect(await rowsOf(s1!.id)).toEqual([]);
    expect(
      (await env.DB.prepare('SELECT COUNT(*) AS n FROM program_assignments').first<{ n: number }>())
        ?.n,
    ).toBe(0);
    expect((await s1!.call('GET', '/sync/pull')).status).toBe(200);
  });

  it('validates the request', async () => {
    const h = makeHarness();
    const [coach, s1] = await people(h, 'coach', 's1');
    await coach!.link(s1!);
    const bad = async (body: unknown) =>
      (await coach!.call('POST', '/coach/assignments', body)).status;
    const p = PROGRAM();
    expect(await bad({ studentIds: [], program: p })).toBe(400);
    expect(await bad({ studentIds: [s1!.id, s1!.id], program: p })).toBe(400);
    expect(await bad({ studentIds: [s1!.id] })).toBe(400);
    expect(await bad({ studentIds: [s1!.id], program: { ...p, name: '  ' } })).toBe(400);
    expect(await bad({ studentIds: [s1!.id], program: { ...p, weeks: [] } })).toBe(400);
    expect(await bad({ studentIds: [s1!.id], program: p, startWeek: 2 })).toBe(400);
    expect(await bad({ studentIds: [s1!.id], program: p, startWeek: -1 })).toBe(400);
    const unknownExercise = PROGRAM();
    unknownExercise.weeks[0]!.days[0]!.exercises[1]!.exerciseId = 'nope';
    expect(await bad({ studentIds: [s1!.id], program: unknownExercise })).toBe(400);
    const lonelyGroup = PROGRAM();
    delete lonelyGroup.weeks[0]!.days[0]!.exercises[1]!.groupId;
    expect(await bad({ studentIds: [s1!.id], program: lonelyGroup })).toBe(400);
    const badRest = PROGRAM();
    badRest.weeks[0]!.days[0]!.exercises[2]!.restSeconds = 20;
    expect(await bad({ studentIds: [s1!.id], program: badRest })).toBe(400);
    const seedClash = PROGRAM();
    seedClash.exercises[0]!.id = 'seed-mine';
    expect(await bad({ studentIds: [s1!.id], program: seedClash })).toBe(400);
    expect((await h.request('/coach/assignments', { method: 'POST' })).status).toBe(401);
    expect(await rowsOf(s1!.id)).toEqual([]);
  });
});

describe('editing and removing', () => {
  it('applies a coach edit while the student is offline, keeping what the student set', async () => {
    const h = makeHarness();
    const [coach, student] = await people(h, 'coach', 'student');
    await coach!.link(student!);
    const [a] = await assigned(coach!, [student!.id]);
    const first = await student!.pull();
    const lastSeq = first[first.length - 1]!.serverSeq;

    // The student activates the routine (their own field) with a later stamp.
    const routine = payloadOf(first, a!.id)!;
    const [r] = await student!.push([
      {
        entity: 'routine',
        id: a!.id,
        updatedAt: stamp(60),
        deletedAt: null,
        payload: { ...routine, isActive: true, updatedAt: new Date(START + 60000).toISOString() },
      },
    ]);
    expect(r?.status).toBe('accepted');
    const afterToggle = lastSeq + 1;

    // The coach edits: rename the day, drop p3, add p4, rename the program.
    const edited = PROGRAM('PPL v2');
    const day = edited.weeks[0]!.days[0]!;
    day.id = `${a!.id}:d1`;
    day.name = 'Push A';
    day.groups[0]!.id = `${a!.id}:g1`;
    day.exercises = day.exercises.slice(0, 2).map((e) => ({
      ...e,
      id: `${a!.id}:${e.id}`,
      groupId: `${a!.id}:g1`,
    }));
    day.exercises.push({
      id: 'p4',
      exerciseId: 'seed-curl',
      repsMode: 'same',
      plannedSets: [{ reps: '12' }],
    });
    edited.weeks[0]!.id = `${a!.id}:w1`;
    const res = await coach!.call('PUT', `/coach/assignments/${a!.id}`, {
      baseVersion: 1,
      program: edited,
    });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { assignment: { version: number } }).assignment).toMatchObject({
      version: 2,
      name: 'PPL v2',
    });

    // The student comes back online and pulls just the changes.
    const pulled = await student!.pull(afterToggle);
    const ids = pulled.map((c) => c.id).sort();
    expect(ids).toEqual([a!.id, `${a!.id}:d1`, `${a!.id}:p3`, `${a!.id}:p4`].sort());
    expect(payloadOf(pulled, a!.id)).toMatchObject({
      name: 'PPL v2',
      isActive: true,
      archived: false,
      authorId: coach!.id,
    });
    expect(payloadOf(pulled, `${a!.id}:d1`)).toMatchObject({ name: 'Push A' });
    expect(payloadOf(pulled, `${a!.id}:p3`)).toBeNull();
    expect(pulled.find((c) => c.id === `${a!.id}:p3`)?.deletedAt).toBeTruthy();
    expect(payloadOf(pulled, `${a!.id}:p4`)).toMatchObject({ exerciseId: 'seed-curl', order: 2 });
    // The coach's stamp beats the student's later one.
    const routineStamp = pulled.find((c) => c.id === a!.id)!.updatedAt;
    expect(routineStamp > stamp(60)).toBe(true);
    expect(routineStamp).toMatch(/@coach:/);
    const seqs = pulled.map((c) => c.serverSeq);
    expect(seqs).toEqual([...seqs].sort((x, y) => x - y));
    expect(Math.min(...seqs)).toBe(afterToggle + 1);
  });

  it('answers version_conflict with the current assignment when baseVersion is old', async () => {
    const h = makeHarness();
    const [coach, student] = await people(h, 'coach', 'student');
    await coach!.link(student!);
    const [a] = await assigned(coach!, [student!.id]);
    const detail = (await (
      await coach!.call('GET', `/coach/assignments/${a!.id}`)
    ).json()) as AssignmentDetailResponse;
    const put = (baseVersion: number, program: ProgramDoc) =>
      coach!.call('PUT', `/coach/assignments/${a!.id}`, { baseVersion, program });
    expect((await put(1, { ...detail.program, name: 'v2' })).status).toBe(200);
    const stale = await put(1, { ...detail.program, name: 'other tab' });
    expect(stale.status).toBe(409);
    const body = (await stale.json()) as {
      error: string;
      current: AssignmentDetailResponse;
    };
    expect(body.error).toBe('version_conflict');
    expect(body.current.assignment.version).toBe(2);
    expect(body.current.program.name).toBe('v2');
    // Two racing PUTs with the same base: exactly one wins.
    const [x, y] = await Promise.all([
      put(2, { ...detail.program, name: 'x' }),
      put(2, { ...detail.program, name: 'y' }),
    ]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    const rows = await rowsOf(student!.id, `entity = 'routine'`);
    expect(JSON.parse(rows[0]!.payload!).name).toBe(
      (
        (await (
          await coach!.call('GET', `/coach/assignments/${a!.id}`)
        ).json()) as AssignmentDetailResponse
      ).program.name,
    );
  });

  it('removes the program with tombstones and keeps the shared exercise', async () => {
    const h = makeHarness();
    const [coach, student] = await people(h, 'coach', 'student');
    await coach!.link(student!);
    const [a] = await assigned(coach!, [student!.id]);
    const before = await student!.pull();
    const last = before[before.length - 1]!.serverSeq;
    expect((await coach!.call('DELETE', `/coach/assignments/${a!.id}`)).status).toBe(204);
    const pulled = await student!.pull(last);
    expect(pulled).toHaveLength(before.length - 1);
    for (const c of pulled) {
      expect(c.payload).toBeNull();
      expect(c.deletedAt).toBeTruthy();
    }
    expect(pulled.some((c) => c.id.startsWith('cx:'))).toBe(false);
    const list = (await (
      await coach!.call('GET', `/coach/students/${student!.id}/assignments`)
    ).json()) as AssignmentsResponse;
    expect(list.assignments).toEqual([]);
    expect((await coach!.call('GET', `/coach/assignments/${a!.id}`)).status).toBe(404);
    expect((await coach!.call('DELETE', `/coach/assignments/${a!.id}`)).status).toBe(404);
  });
});

describe('who may edit what', () => {
  it("keeps one coach out of another coach's assignment and out of the student's own routines", async () => {
    const h = makeHarness();
    const [a, b, student] = await people(h, 'coacha', 'coachb', 'student');
    await a!.link(student!);
    await b!.link(student!);
    const [asgA] = await assigned(a!, [student!.id]);
    const [asgB] = await assigned(b!, [student!.id], PROGRAM('De B'));
    // The student's own routine.
    await student!.push([
      {
        entity: 'routine',
        id: 'mine',
        updatedAt: stamp(1),
        deletedAt: null,
        payload: { id: 'mine', name: 'Mía', isActive: false, archived: false },
      },
    ]);
    const snapshot = JSON.stringify(await rowsOf(student!.id));

    for (const [method, body] of [
      ['GET', undefined],
      ['PUT', { baseVersion: 1, program: PROGRAM('hack') }],
      ['DELETE', undefined],
    ] as const) {
      expect(
        (await a!.call(method, `/coach/assignments/${asgB!.id}`, body)).status,
        `${method} B`,
      ).toBe(404);
      expect(
        (await a!.call(method, '/coach/assignments/mine', body)).status,
        `${method} mine`,
      ).toBe(404);
    }
    expect(JSON.stringify(await rowsOf(student!.id))).toBe(snapshot);
    // Each sees only their own in the student's list.
    const list = (await (
      await a!.call('GET', `/coach/students/${student!.id}/assignments`)
    ).json()) as AssignmentsResponse;
    expect(list.assignments.map((x) => x.id)).toEqual([asgA!.id]);
    // An id that is not the caller's student is a 404 too.
    expect((await a!.call('GET', `/coach/students/${b!.id}/assignments`)).status).toBe(404);
  });

  it('rejects the student editing an assigned program but lets them activate and archive it', async () => {
    const h = makeHarness();
    const [coach, student] = await people(h, 'coach', 'student');
    await coach!.link(student!);
    const [a] = await assigned(coach!, [student!.id]);
    const pulled = await student!.pull();
    const routine = payloadOf(pulled, a!.id)!;
    const day = payloadOf(pulled, `${a!.id}:d1`)!;
    const exercise = payloadOf(pulled, `cx:${student!.id}:${coach!.id}:e1`)!;

    const results = await student!.push([
      {
        entity: 'routine',
        id: a!.id,
        updatedAt: stamp(10),
        deletedAt: null,
        payload: { ...routine, name: 'Mía ahora' },
      },
      {
        entity: 'routineDay',
        id: `${a!.id}:d1`,
        updatedAt: stamp(10),
        deletedAt: null,
        payload: { ...day, name: 'Hack' },
      },
      {
        entity: 'routineDay',
        id: `${a!.id}:d2`,
        updatedAt: stamp(10),
        deletedAt: new Date(START).toISOString(),
        payload: null,
      },
      {
        entity: 'exercise',
        id: `cx:${student!.id}:${coach!.id}:e1`,
        updatedAt: stamp(10),
        deletedAt: null,
        payload: { ...exercise, notes: 'mi nota' },
      },
      {
        entity: 'routine',
        id: a!.id,
        updatedAt: stamp(11),
        deletedAt: null,
        payload: { ...routine, isActive: true, authorId: student!.id },
      },
    ]);
    expect(results.map((r) => [r.status, r.reason])).toEqual([
      ['rejected', 'read_only'],
      ['rejected', 'read_only'],
      ['rejected', 'read_only'],
      ['rejected', 'read_only'],
      ['rejected', 'read_only'],
    ]);
    expect(results[0]!.current).toMatchObject({ entity: 'routine', id: a!.id });
    expect(results[0]!.current?.payload).toMatchObject({ name: 'PPL', isActive: false });
    expect(results[1]!.current?.payload).toMatchObject({ name: 'Push' });
    expect(results[2]!.current?.deletedAt).toBeNull();
    expect(results[0]!.current?.serverSeq).toBeGreaterThan(0);
    const unchanged = await rowsOf(student!.id, `entity = 'routine'`);
    expect(JSON.parse(unchanged[0]!.payload!)).toMatchObject({ name: 'PPL', isActive: false });

    const ok = await student!.push([
      {
        entity: 'routine',
        id: a!.id,
        updatedAt: stamp(20),
        deletedAt: null,
        payload: { ...routine, isActive: true, updatedAt: new Date(START + 20000).toISOString() },
      },
      {
        entity: 'routine',
        id: a!.id,
        updatedAt: stamp(21),
        deletedAt: null,
        payload: {
          ...routine,
          isActive: true,
          archived: true,
          updatedAt: new Date(START + 21000).toISOString(),
        },
      },
    ]);
    expect(ok.map((r) => r.status)).toEqual(['accepted', 'accepted']);
    const after = await rowsOf(student!.id, `entity = 'routine'`);
    expect(after[0]!.author_id).toBe(coach!.id);
    expect(JSON.parse(after[0]!.payload!)).toMatchObject({
      name: 'PPL',
      isActive: true,
      archived: true,
      authorId: coach!.id,
    });
    expect(after[0]!.updated_at).toBe(stamp(21));
  });

  it('lets the student mark a coach comment as read and nothing else, and own rows stay free', async () => {
    const h = makeHarness();
    const [coach, student] = await people(h, 'coach', 'student');
    await coach!.link(student!);
    const comment = {
      id: 'c1',
      workoutId: 'w1',
      authorId: coach!.id,
      authorName: 'Lucía',
      text: 'bien',
      createdAt: 'x',
      updatedAt: 'x',
    };
    await env.DB.prepare(
      `INSERT INTO sync_rows (entity, id, owner_id, author_id, payload, updated_at, device_id, server_seq)
       VALUES ('workoutComment', 'c1', ?, ?, ?, ?, 'coach', 1)`,
    )
      .bind(student!.id, coach!.id, JSON.stringify(comment), stamp(-5))
      .run();
    const results = await student!.push([
      {
        entity: 'workoutComment',
        id: 'c1',
        updatedAt: stamp(1),
        deletedAt: null,
        payload: { ...comment, text: 'editado' },
      },
      {
        entity: 'workoutComment',
        id: 'c1',
        updatedAt: stamp(2),
        deletedAt: null,
        payload: { ...comment, readAt: 'now' },
      },
      {
        entity: 'routine',
        id: 'own',
        updatedAt: stamp(3),
        deletedAt: null,
        payload: { id: 'own', name: 'x' },
      },
      {
        entity: 'routine',
        id: 'own',
        updatedAt: stamp(4),
        deletedAt: null,
        payload: { id: 'own', name: 'y' },
      },
    ]);
    expect(results.map((r) => r.status)).toEqual(['rejected', 'accepted', 'accepted', 'accepted']);
    expect(results[0]!.reason).toBe('read_only');
    const [row] = await rowsOf(student!.id, `entity = 'workoutComment'`);
    expect(JSON.parse(row!.payload!)).toMatchObject({ text: 'bien', readAt: 'now' });
  });
});

describe('cutting the link with an assigned program', () => {
  it('releases the program to the student, tombstones comments and locks the ex-coach out', async () => {
    const h = makeHarness();
    const [coach, student] = await people(h, 'coach', 'student');
    const linkId = await coach!.link(student!);
    const [a] = await assigned(coach!, [student!.id]);
    await env.DB.prepare(
      `INSERT INTO sync_rows (entity, id, owner_id, author_id, payload, updated_at, device_id, server_seq)
       VALUES ('workoutComment', 'c1', ?1, ?2, '{"text":"bien"}', ?3, 'coach',
         (SELECT seq FROM users WHERE id = ?1) + 1)`,
    )
      .bind(student!.id, coach!.id, stamp(-5))
      .run();
    await env.DB.prepare('UPDATE users SET seq = seq + 1 WHERE id = ?').bind(student!.id).run();
    const first = await student!.pull();
    const lastSeq = Math.max(...first.map((c) => c.serverSeq));

    expect((await student!.call('DELETE', `/links/${linkId}`)).status).toBe(204);

    const changes = await student!.pull(lastSeq);
    const byId = new Map(changes.map((c) => [c.id, c]));
    expect(payloadOf(changes, a!.id)).toMatchObject({ authorId: student!.id, authorName: 'coach' });
    expect(payloadOf(changes, `${a!.id}:d1`)).not.toBeNull();
    expect(byId.get('c1')).toMatchObject({ payload: null });
    expect(byId.get('c1')?.deletedAt).toBeTruthy();
    const stored = await rowsOf(student!.id, `entity = 'routine'`);
    expect(stored[0]!.author_id).toBe(student!.id);

    // Now the student's own: edits go through.
    const routine = payloadOf(changes, a!.id)!;
    const [r] = await student!.push([
      {
        entity: 'routine',
        id: a!.id,
        updatedAt: stamp(100),
        deletedAt: null,
        payload: { ...routine, name: 'Mi PPL', updatedAt: new Date(START + 100000).toISOString() },
      },
    ]);
    expect(r?.status).toBe('accepted');
    const day = payloadOf(changes, `${a!.id}:d1`)!;
    const [d] = await student!.push([
      {
        entity: 'routineDay',
        id: `${a!.id}:d1`,
        updatedAt: stamp(101),
        deletedAt: null,
        payload: { ...day, name: 'Mío' },
      },
    ]);
    expect(d?.status).toBe('accepted');

    // The ex-coach gets 404 on everything about this student.
    expect((await coach!.call('GET', `/coach/assignments/${a!.id}`)).status).toBe(404);
    expect(
      (
        await coach!.call('PUT', `/coach/assignments/${a!.id}`, {
          baseVersion: 1,
          program: PROGRAM('x'),
        })
      ).status,
    ).toBe(404);
    expect((await coach!.call('DELETE', `/coach/assignments/${a!.id}`)).status).toBe(404);
    expect((await coach!.call('GET', `/coach/students/${student!.id}/assignments`)).status).toBe(
      404,
    );
    expect((await coach!.assign([student!.id])).status).toBe(404);
    expect(
      (await env.DB.prepare('SELECT COUNT(*) AS n FROM program_assignments').first<{ n: number }>())
        ?.n,
    ).toBe(0);
  });
});
