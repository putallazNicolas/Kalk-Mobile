import type { FetchLike } from './engine';
import { createCoachClient } from './coachClient';

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
}

/** Answers from `responses` in order (the last one repeats) and records every call. */
function transport(responses: ({ status: number; body?: unknown } | 'offline')[]) {
  const calls: Call[] = [];
  let i = 0;
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, ...init });
    const next = responses[Math.min(i++, responses.length - 1)]!;
    if (next === 'offline') throw new TypeError('Network request failed');
    return {
      status: next.status,
      json: async () => {
        if (next.status === 204) throw new Error('no body');
        return next.body ?? null;
      },
    };
  };
  return { calls, t: { baseUrl: 'https://api.test/', fetch } };
}

const tokens = (...seen: (string | null)[]) => {
  const asked: boolean[] = [];
  let n = 0;
  return {
    asked,
    get: async (force?: boolean) => {
      asked.push(force === true);
      return seen[Math.min(n++, seen.length - 1)] ?? null;
    },
  };
};

describe('createCoachClient', () => {
  it('sends the bearer token and returns the body on success', async () => {
    const { calls, t } = transport([{ status: 200, body: { displayName: 'Lucía' } }]);
    const client = createCoachClient(t, async () => 'tok');
    expect(await client.setProfile('Lucía')).toEqual({
      ok: true,
      value: { displayName: 'Lucía' },
    });
    expect(calls[0]).toMatchObject({
      url: 'https://api.test/me/profile',
      method: 'PUT',
      headers: { authorization: 'Bearer tok', 'content-type': 'application/json' },
      body: '{"displayName":"Lucía"}',
    });
  });

  it('reads the profile name, null when none', async () => {
    const { calls, t } = transport([{ status: 200, body: { displayName: null } }]);
    const client = createCoachClient(t, async () => 'tok');
    expect(await client.getProfile()).toEqual({ ok: true, value: { displayName: null } });
    expect(calls[0]).toMatchObject({ url: 'https://api.test/me/profile', method: 'GET' });
  });

  it('maps every endpoint to its verb, path and body', async () => {
    const { calls, t } = transport([{ status: 200, body: {} }]);
    const c = createCoachClient(t, async () => 'tok');
    const doc = { name: 'P', weeks: [], exercises: [] };
    await c.createInvite('Juan');
    await c.createInvite();
    await c.listInvites();
    await c.renewInvite('i1');
    await c.cancelInvite('i1');
    await c.previewInvite('KLK4829');
    await c.acceptInvite('KLK4829');
    await c.rejectInvite('KLK4829');
    await c.listLinks();
    await c.cutLink('l1');
    await c.assign({ studentIds: ['u1'], program: doc });
    await c.listAssignments('u1');
    await c.getAssignment('a1');
    await c.updateAssignment('a1', { baseVersion: 1, program: doc });
    await c.deleteAssignment('a1');
    await c.students('2026-12-07T03:00:00.000Z');
    await c.students();
    await c.workouts('u1');
    await c.workouts('u1', { cursor: 'a b', limit: 20 });
    await c.workout('u1', 'w1');
    await c.routines('u1');
    await c.exercises('u1');
    await c.records('u1');
    await c.progress('u1', 'seed-squat');
    await c.markWorkoutSeen('u1', '2026-12-10T10:00:00.000Z');
    await c.createComment('w1', 'Bien');
    await c.editComment('c1', 'Mejor');
    await c.deleteComment('c1');
    expect(calls.map((x) => `${x.method} ${x.url.replace('https://api.test', '')}`)).toEqual([
      'POST /coach/invites',
      'POST /coach/invites',
      'GET /coach/invites',
      'POST /coach/invites/i1/renew',
      'DELETE /coach/invites/i1',
      'GET /invites/KLK4829',
      'POST /invites/KLK4829/accept',
      'POST /invites/KLK4829/reject',
      'GET /links',
      'DELETE /links/l1',
      'POST /coach/assignments',
      'GET /coach/students/u1/assignments',
      'GET /coach/assignments/a1',
      'PUT /coach/assignments/a1',
      'DELETE /coach/assignments/a1',
      'GET /coach/students?since=2026-12-07T03%3A00%3A00.000Z',
      'GET /coach/students',
      'GET /coach/students/u1/workouts',
      'GET /coach/students/u1/workouts?cursor=a%20b&limit=20',
      'GET /coach/students/u1/workouts/w1',
      'GET /coach/students/u1/routines',
      'GET /coach/students/u1/exercises',
      'GET /coach/students/u1/records',
      'GET /coach/students/u1/progress?exerciseId=seed-squat',
      'POST /coach/students/u1/seen',
      'POST /coach/workouts/w1/comments',
      'PATCH /coach/comments/c1',
      'DELETE /coach/comments/c1',
    ]);
    expect(calls[0]!.body).toBe('{"label":"Juan"}');
    expect(calls[1]!.body).toBe('{}');
    expect(calls[6]!.body).toBe('{"consent":true}');
    expect(calls[3]!.body).toBeUndefined();
    expect(calls.find((x) => x.url.endsWith('/seen'))!.body).toBe(
      '{"workoutStartedAt":"2026-12-10T10:00:00.000Z"}',
    );
  });

  it('succeeds on a 204 with no body', async () => {
    const { t } = transport([{ status: 204 }]);
    const client = createCoachClient(t, async () => 'tok');
    expect(await client.cutLink('l1')).toEqual({ ok: true, value: null });
  });

  it('reports offline when fetch rejects, when the token source rejects or on a 5xx', async () => {
    const client = createCoachClient(transport(['offline']).t, async () => 'tok');
    expect(await client.listLinks()).toEqual({ ok: false, reason: 'offline' });
    const noToken = createCoachClient(transport([{ status: 200 }]).t, async () => {
      throw new Error('network');
    });
    expect(await noToken.listLinks()).toEqual({ ok: false, reason: 'offline' });
    const down = createCoachClient(transport([{ status: 503 }]).t, async () => 'tok');
    expect(await down.listLinks()).toEqual({ ok: false, reason: 'offline' });
  });

  it('refreshes the token once on a 401 and retries', async () => {
    const { calls, t } = transport([
      { status: 401 },
      { status: 200, body: { asCoach: [], asStudent: [] } },
    ]);
    const source = tokens('old', 'new');
    const client = createCoachClient(t, source.get);
    expect(await client.listLinks()).toEqual({
      ok: true,
      value: { asCoach: [], asStudent: [] },
    });
    expect(source.asked).toEqual([false, true]);
    expect(calls.map((c) => c.headers.authorization)).toEqual(['Bearer old', 'Bearer new']);
  });

  it('is unauthorized when the retry is also refused, or there is no session', async () => {
    const { calls, t } = transport([{ status: 401 }]);
    const client = createCoachClient(t, tokens('a', 'b').get);
    expect(await client.listLinks()).toEqual({ ok: false, reason: 'unauthorized' });
    expect(calls).toHaveLength(2);
    const none = transport([{ status: 200 }]);
    expect(await createCoachClient(none.t, async () => null).listLinks()).toEqual({
      ok: false,
      reason: 'unauthorized',
    });
    expect(none.calls).toHaveLength(0);
    const refused = createCoachClient(transport([{ status: 401 }]).t, tokens('a', null).get);
    expect(await refused.listLinks()).toEqual({ ok: false, reason: 'unauthorized' });
  });

  it('maps the other statuses', async () => {
    const cases: [number, string][] = [
      [400, 'invalid'],
      [404, 'not_found'],
      [409, 'version_conflict'],
      [429, 'rate_limited'],
      [403, 'error'],
    ];
    for (const [status, reason] of cases) {
      const client = createCoachClient(
        transport([{ status, body: { error: 'x' } }]).t,
        async () => 'tok',
      );
      expect(await client.getAssignment('a1')).toEqual({ ok: false, reason });
    }
  });

  it('hands over the server row of a version conflict', async () => {
    const current = { assignment: { id: 'a1', version: 3 } };
    const client = createCoachClient(
      transport([{ status: 409, body: { error: 'version_conflict', current } }]).t,
      async () => 'tok',
    );
    const doc = { name: 'P', weeks: [], exercises: [] };
    expect(await client.updateAssignment('a1', { baseVersion: 1, program: doc })).toEqual({
      ok: false,
      reason: 'version_conflict',
      current,
    });
  });
});
