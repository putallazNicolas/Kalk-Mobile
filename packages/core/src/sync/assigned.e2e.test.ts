/**
 * End to end (real Worker, real SQLite store, real sync engine): what a phone pushes after the
 * student's only allowed edits on rows a coach wrote (activate / archive the assigned routine, mark a
 * coach comment read) is accepted by the server's `read_only` check (docs/V3-PLAN.md §2). Guards
 * against the phone re-serializing a pulled row differently from what the server stored.
 */
import type { AuthSession, ProgramDoc, SyncPushResponse } from '../contracts';
import type { FetchLike } from './engine';
import { ManualClock, phone } from '../testing/syncHarness';
import { startWorker, type RunningWorker } from '../testing/workerHarness';

jest.setTimeout(180_000);

let worker: RunningWorker;
beforeAll(async () => {
  worker = await startWorker(['coach@assigned.test', 'student@assigned.test']);
});
afterAll(async () => {
  await worker?.stop();
});

const PROGRAM: ProgramDoc = {
  name: 'PPL',
  exercises: [
    {
      id: 'e1',
      name: 'Press de Lucía',
      muscleGroup: 'chest',
      secondaryMuscleGroups: ['triceps'],
      equipment: 'barbell',
      trackingType: 'reps',
      movementPattern: 'push_upper',
    },
    {
      id: 'e2',
      name: 'Plancha lastrada',
      muscleGroup: 'core',
      trackingType: 'time',
      usesLoad: true,
      movementPattern: 'isolation',
    },
  ],
  weeks: [
    {
      id: 'w1',
      name: 'Semana 1',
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
              repsMode: 'perSet',
              plannedSets: [{ reps: '8' }, { reps: '10', weightKg: 40.5 }],
              restSeconds: 90,
            },
            {
              id: 'p3',
              exerciseId: 'e2',
              repsMode: 'same',
              plannedSets: [{ reps: '', durationSeconds: 30 }],
            },
          ],
        },
        { id: 'd2', name: 'Pull', groups: [], exercises: [] },
      ],
    },
  ],
};

describe('student edits on a coach-written program, through the real client', () => {
  it('activates, archives and marks a comment read: every pushed row is accepted', async () => {
    const api = async (
      session: AuthSession,
      method: 'GET' | 'POST' | 'DELETE',
      path: string,
      body?: unknown,
    ) => {
      const res = await worker.fetch(worker.baseUrl + path, {
        method,
        headers: {
          authorization: `Bearer ${session.accessToken}`,
          'content-type': 'application/json',
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: res.status, json: (await res.json().catch(() => null)) as unknown };
    };
    const coach = await worker.login('coach@assigned.test', 'coach-dev');
    const student = await worker.login('student@assigned.test', 'student-dev');

    const invite = await api(coach, 'POST', '/coach/invites', {});
    const code = (invite.json as { code: string }).code;
    expect((await api(student, 'POST', `/invites/${code}/accept`, { consent: true })).status).toBe(
      200,
    );
    const assigned = await api(coach, 'POST', '/coach/assignments', {
      studentIds: [student.user.id],
      program: PROGRAM,
    });
    expect(assigned.status).toBe(201);
    const assignmentId = (assigned.json as { assignments: { id: string }[] }).assignments[0]!.id;

    // The student's phone, recording what the server answers to every push.
    const pushes: SyncPushResponse[] = [];
    const recording: FetchLike = async (url, init) => {
      const res = await worker.fetch(url, init);
      const body: unknown = await res.json();
      if (url.endsWith('/sync/push')) pushes.push(body as SyncPushResponse);
      return { status: res.status, json: async () => body };
    };
    const clock = new ManualClock();
    const c = await phone({ baseUrl: worker.baseUrl, fetch: recording }, clock);
    await c.engine.login(student);
    const routines = await c.repos.routines.list({ includeArchived: true });
    expect(routines.map((r) => r.id)).toContain(assignmentId);
    // Pulled rows leave nothing in the outbox.
    expect(c.engine.getSnapshot().pending).toBe(0);
    const accepted = () => pushes.flatMap((p) => p.results).filter((r) => r.status !== 'accepted');

    // "Empezar a usarlo".
    await c.repos.routines.setActive(assignmentId);
    await c.engine.syncNow();
    expect(
      pushes.flatMap((p) => p.results).some((r) => r.entity === 'routine' && r.id === assignmentId),
    ).toBe(true);
    expect(accepted()).toEqual([]);

    const afterActivate = await api(student, 'GET', '/sync/pull?since=0');
    const routineRow = (
      afterActivate.json as { changes: { id: string; payload: Record<string, unknown> }[] }
    ).changes.find((r) => r.id === assignmentId);
    expect(routineRow?.payload).toMatchObject({ isActive: true, archived: false, name: 'PPL' });

    // Archive it (the phone also deactivates an archived routine).
    await c.repos.routines.update(assignmentId, { archived: true });
    await c.engine.syncNow();
    expect(accepted()).toEqual([]);

    // A coach comment (no endpoint creates them yet: seeded in D1 as the API will write it), then "read".
    const comment = {
      id: 'c-1',
      workoutId: 'w-1',
      authorId: coach.user.id,
      authorName: 'Lucía',
      text: 'Bien esa última serie',
      createdAt: '2026-12-06T12:00:00.000Z',
      updatedAt: '2026-12-06T12:00:00.000Z',
    };
    await worker.exec(
      `UPDATE users SET seq = seq + 1 WHERE id = '${student.user.id}';
       INSERT INTO sync_rows (entity, id, owner_id, author_id, payload, updated_at, device_id, server_seq)
       VALUES ('workoutComment', 'c-1', '${student.user.id}', '${coach.user.id}',
         '${JSON.stringify(comment)}', '2026-12-06T12:00:00.000Z#0000@coach:x', 'coach:x',
         (SELECT seq FROM users WHERE id = '${student.user.id}'));`,
    );
    await c.engine.syncNow();
    expect(await c.repos.comments.listByWorkout('w-1')).toHaveLength(1);
    expect(c.engine.getSnapshot().pending).toBe(0);
    await c.repos.comments.markRead('c-1');
    await c.engine.syncNow();
    expect(accepted()).toEqual([]);
    expect(pushes.flatMap((p) => p.results).some((r) => r.entity === 'workoutComment')).toBe(true);

    // The server kept the coach's content and took only the student's fields.
    const pulled = await api(student, 'GET', '/sync/pull?since=0');
    const rows = (
      pulled.json as { changes: { id: string; payload: Record<string, unknown> | null }[] }
    ).changes;
    expect(rows.find((r) => r.id === assignmentId)?.payload).toMatchObject({
      name: 'PPL',
      isActive: false,
      archived: true,
      authorId: coach.user.id,
    });
    expect(rows.find((r) => r.id === 'c-1')?.payload).toMatchObject({
      text: 'Bien esa última serie',
    });
    expect(typeof rows.find((r) => r.id === 'c-1')?.payload?.readAt).toBe('string');
  });
});
