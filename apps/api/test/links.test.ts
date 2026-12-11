import {
  INVITE_CODE_ALPHABET,
  INVITE_RATE_LIMIT_PER_IP,
  INVITE_RATE_LIMIT_PER_USER,
  type AcceptInviteResponse,
  type AuthSession,
  type CoachInvitesResponse,
  type CreateInviteResponse,
  type InvitePreview,
  type LinksResponse,
  type SyncPullResponse,
} from '@gym/core';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { generateInviteCode } from '../src/coach/invites';
import { canCoach } from '../src/coach/permissions';
import { releasePrograms } from '../src/coach/release';
import { makeHarness, START, type Harness } from './helpers';

const DAY_MS = 24 * 60 * 60 * 1000;

/** One logged-in account talking to the API. */
function account(h: Harness, session: AuthSession) {
  const call = (method: string, path: string, body?: unknown, ip?: string) =>
    h.request(path, {
      method,
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        'Content-Type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      ip,
    });
  return {
    id: session.user.id,
    call,
    deleteAccount: () => call('DELETE', '/account'),
    async invite(body?: {
      maxUses?: number;
      expiresInDays?: number;
    }): Promise<CreateInviteResponse> {
      const res = await call('POST', '/coach/invites', body ?? {});
      expect(res.status).toBe(201);
      return (await res.json()) as CreateInviteResponse;
    },
    async invites(): Promise<CoachInvitesResponse['invites']> {
      return ((await (await call('GET', '/coach/invites')).json()) as CoachInvitesResponse).invites;
    },
    async links(): Promise<LinksResponse> {
      return (await (await call('GET', '/links')).json()) as LinksResponse;
    },
    async accept(code: string, ip?: string): Promise<Response> {
      return call('POST', `/invites/${code}/accept`, undefined, ip);
    },
    async pull(since = 0): Promise<SyncPullResponse> {
      return (await (await call('GET', `/sync/pull?since=${since}`)).json()) as SyncPullResponse;
    },
  };
}
type Account = ReturnType<typeof account>;

async function people(h: Harness, ...names: string[]): Promise<Account[]> {
  const out: Account[] = [];
  for (const name of names) out.push(account(h, await h.login(`${name}@example.com`)));
  return out;
}

/** Coach `coach` invites and `student` accepts: returns the link id. */
async function link(coach: Account, student: Account): Promise<string> {
  const invite = await coach.invite();
  const res = await student.accept(invite.code);
  expect(res.status).toBe(200);
  return ((await res.json()) as AcceptInviteResponse).link.id;
}

async function count(sql: string, ...binds: unknown[]): Promise<number> {
  const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${sql}`)
    .bind(...binds)
    .first<{ n: number }>();
  return row?.n ?? -1;
}

interface RowSeed {
  entity: string;
  id: string;
  owner: string;
  author: string | null;
  updatedAt: string;
  seq: number;
  payload?: Record<string, unknown> | null;
}

async function seedRows(rows: RowSeed[]): Promise<void> {
  await env.DB.batch(
    rows.map((r) =>
      env.DB.prepare(
        `INSERT INTO sync_rows (entity, id, owner_id, author_id, payload, updated_at, device_id, server_seq)
         VALUES (?, ?, ?, ?, ?, ?, 'coach-dev', ?)`,
      ).bind(
        r.entity,
        r.id,
        r.owner,
        r.author,
        r.payload === null ? null : JSON.stringify(r.payload ?? { name: r.id }),
        r.updatedAt,
        r.seq,
      ),
    ),
  );
}

describe('profile', () => {
  it('sets a trimmed display name and shows it to the other side', async () => {
    const h = makeHarness();
    const [ana, bea] = await people(h, 'ana', 'bea');
    const res = await ana!.call('PUT', '/me/profile', { displayName: '  Lucía  ' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ displayName: 'Lucía' });
    await link(ana!, bea!);
    const links = await bea!.links();
    expect(links.asStudent[0]?.other).toEqual({
      userId: ana!.id,
      displayName: 'Lucía',
      email: 'ana@example.com',
    });
  });

  it('rejects empty, blank, too long and non-string names, and needs a login', async () => {
    const h = makeHarness();
    const [ana] = await people(h, 'ana');
    for (const displayName of ['', '   ', 'x'.repeat(41), 7, null]) {
      expect((await ana!.call('PUT', '/me/profile', { displayName })).status).toBe(400);
    }
    expect((await ana!.call('PUT', '/me/profile', { displayName: 'x'.repeat(40) })).status).toBe(
      200,
    );
    expect((await h.request('/me/profile', { method: 'PUT' })).status).toBe(401);
  });

  it('falls back to the email local part', async () => {
    const h = makeHarness();
    const [ana, bea] = await people(h, 'ana', 'bea');
    await link(ana!, bea!);
    expect((await ana!.links()).asCoach[0]?.other.displayName).toBe('bea');
    expect((await bea!.links()).asStudent[0]?.other.displayName).toBe('ana');
  });
});

describe('invites', () => {
  it('generates codes over the alphabet only', () => {
    for (let i = 0; i < 200; i++) {
      const code = generateInviteCode();
      expect(code).toHaveLength(8);
      for (const ch of code) expect(INVITE_CODE_ALPHABET).toContain(ch);
    }
  });

  it('creates with defaults, lists without the code, stores only a hash', async () => {
    const h = makeHarness();
    const [ana] = await people(h, 'ana');
    const invite = await ana!.invite();
    expect(invite).toMatchObject({ maxUses: 1, uses: 0, accepted: 0, rejected: 0 });
    expect(invite.code).toMatch(/^[2-9A-Z]{4}-[2-9A-Z]{4}$/);
    expect(invite.url).toBe(`https://kalk.com.ar/i/${invite.code.replace('-', '')}`);
    expect(Date.parse(invite.expiresAt)).toBe(START + 7 * DAY_MS);

    const list = await ana!.invites();
    expect(list).toHaveLength(1);
    expect(JSON.stringify(list)).not.toContain(invite.code.replace('-', ''));
    const row = await env.DB.prepare('SELECT * FROM coach_invites').first<
      Record<string, unknown>
    >();
    expect(JSON.stringify(row)).not.toContain(invite.code.replace('-', ''));
    expect(String(row?.code_hash)).toMatch(/^[0-9a-f]{64}$/);
    expect(row?.org_id).toBeNull();
  });

  it('honours maxUses and expiresInDays and validates them', async () => {
    const h = makeHarness();
    const [ana] = await people(h, 'ana');
    const invite = await ana!.invite({ maxUses: 50, expiresInDays: 30 });
    expect(invite.maxUses).toBe(50);
    expect(Date.parse(invite.expiresAt)).toBe(START + 30 * DAY_MS);
    const bad = [
      { maxUses: 0 },
      { maxUses: 51 },
      { maxUses: 1.5 },
      { maxUses: '2' },
      { expiresInDays: 0 },
      { expiresInDays: 31 },
    ];
    for (const body of bad)
      expect((await ana!.call('POST', '/coach/invites', body)).status).toBe(400);
    expect((await ana!.call('POST', '/coach/invites', [])).status).toBe(400);
    const empty = await h.request('/coach/invites', {
      method: 'POST',
      headers: { Authorization: `Bearer ${(await h.login('x@example.com')).accessToken}` },
    });
    expect(empty.status).toBe(201);
  });

  it('revokes (idempotently) and lists the revocation', async () => {
    const h = makeHarness();
    const [ana, bea] = await people(h, 'ana', 'bea');
    const invite = await ana!.invite();
    expect((await ana!.call('DELETE', `/coach/invites/${invite.id}`)).status).toBe(204);
    expect((await ana!.call('DELETE', `/coach/invites/${invite.id}`)).status).toBe(204);
    expect((await ana!.invites())[0]?.revokedAt).toBeDefined();
    expect((await bea!.accept(invite.code)).status).toBe(404);
    expect((await ana!.call('DELETE', '/coach/invites/nope')).status).toBe(404);
  });

  it("keeps each coach's invites private", async () => {
    const h = makeHarness();
    const [ana, bea, cris] = await people(h, 'ana', 'bea', 'cris');
    const mine = await ana!.invite();
    await bea!.invite();
    expect((await ana!.invites()).map((i) => i.id)).toEqual([mine.id]);
    expect((await bea!.call('DELETE', `/coach/invites/${mine.id}`)).status).toBe(404);
    expect((await ana!.invites())[0]?.revokedAt).toBeUndefined();
    expect((await cris!.accept(mine.code)).status).toBe(200);
  });

  it('previews with the coach name and accepts with or without dash and in lower case', async () => {
    const h = makeHarness();
    const [ana, bea, cris] = await people(h, 'ana', 'bea', 'cris');
    await ana!.call('PUT', '/me/profile', { displayName: 'Lucía' });
    const invite = await ana!.invite({ maxUses: 2 });
    const preview = await bea!.call('GET', `/invites/${invite.code.toLowerCase()}`);
    expect(preview.status).toBe(200);
    expect(await preview.json()).toEqual({
      coach: { displayName: 'Lucía' },
      expiresAt: invite.expiresAt,
    } satisfies InvitePreview);
    // A preview spends nothing.
    expect((await ana!.invites())[0]?.uses).toBe(0);

    const accepted = await bea!.accept(invite.code.toLowerCase());
    expect(accepted.status).toBe(200);
    const body = (await accepted.json()) as AcceptInviteResponse;
    expect(body.link).toMatchObject({
      status: 'active',
      other: { userId: ana!.id, displayName: 'Lucía' },
    });
    expect((await cris!.accept(invite.code.replace('-', ''))).status).toBe(200);
    expect((await ana!.invites())[0]).toMatchObject({ uses: 2, accepted: 2 });
    expect((await ana!.links()).asCoach).toHaveLength(2);
  });

  it('answers 404 not_found alike for malformed, unknown, expired, revoked and used-up codes', async () => {
    const h = makeHarness();
    const [ana, bea] = await people(h, 'ana', 'bea');
    const used = await ana!.invite();
    await bea!.accept(used.code);
    const revoked = await ana!.invite();
    await ana!.call('DELETE', `/coach/invites/${revoked.id}`);
    const expiring = await ana!.invite({ expiresInDays: 1 });
    const live = await ana!.invite({ expiresInDays: 3 });
    h.clock.now += 2 * DAY_MS;
    const [cris2, dani2, eli2] = await people(h, 'cris2', 'dani2', 'eli2');

    const codes = [
      'nope',
      '0000-0000',
      'ABCD-EFG',
      'ZZZZZZZZ',
      used.code,
      revoked.code,
      expiring.code,
    ];
    // Each account stays under its own rate limit: one verb per account.
    const verbs = [
      [cris2!, 'GET', ''],
      [dani2!, 'POST', '/accept'],
      [eli2!, 'POST', '/reject'],
    ] as const;
    for (const [who, method, suffix] of verbs) {
      for (const code of codes) {
        const res = await who.call(method, `/invites/${encodeURIComponent(code)}${suffix}`);
        expect(res.status, `${method} ${code}${suffix}`).toBe(404);
        expect(await res.json()).toEqual({ error: 'not_found' });
      }
    }
    const gus = account(h, await h.login('gus@example.com'));
    expect((await gus.accept(live.code)).status).toBe(200);
  });

  it('needs a login', async () => {
    const h = makeHarness();
    expect((await h.request('/invites/ABCD2345')).status).toBe(401);
    expect((await h.request('/coach/invites')).status).toBe(401);
    expect((await h.request('/links')).status).toBe(401);
  });

  it('records a rejection once, spends no use, and lets the student accept later', async () => {
    const h = makeHarness();
    const [ana, bea] = await people(h, 'ana', 'bea');
    const invite = await ana!.invite({ maxUses: 2 });
    expect((await bea!.call('POST', `/invites/${invite.code}/reject`)).status).toBe(204);
    expect((await bea!.call('POST', `/invites/${invite.code}/reject`)).status).toBe(204);
    expect((await ana!.invites())[0]).toMatchObject({ uses: 0, accepted: 0, rejected: 1 });
    expect((await bea!.accept(invite.code)).status).toBe(200);
    // A later reject never overwrites the acceptance.
    expect((await bea!.call('POST', `/invites/${invite.code}/reject`)).status).toBe(204);
    expect((await ana!.invites())[0]).toMatchObject({ uses: 1, accepted: 1, rejected: 0 });
  });

  it('refuses to accept or reject your own invite', async () => {
    const h = makeHarness();
    const [ana] = await people(h, 'ana');
    const invite = await ana!.invite();
    expect((await ana!.accept(invite.code)).status).toBe(400);
    expect((await ana!.call('POST', `/invites/${invite.code}/reject`)).status).toBe(400);
    expect((await ana!.invites())[0]?.uses).toBe(0);
    expect((await ana!.links()).asCoach).toEqual([]);
  });

  it('accepting again with an active link returns it and spends no use', async () => {
    const h = makeHarness();
    const [ana, bea] = await people(h, 'ana', 'bea');
    const invite = await ana!.invite({ maxUses: 3 });
    const first = (await (await bea!.accept(invite.code)).json()) as AcceptInviteResponse;
    const again = await bea!.accept(invite.code);
    expect(again.status).toBe(200);
    expect(((await again.json()) as AcceptInviteResponse).link.id).toBe(first.link.id);
    // Another invite of the same coach, same student: the same link.
    const other = await ana!.invite();
    const third = (await (await bea!.accept(other.code)).json()) as AcceptInviteResponse;
    expect(third.link.id).toBe(first.link.id);
    expect((await ana!.invites()).map((i) => i.uses).sort()).toEqual([0, 1]);
    expect(await count('coach_links')).toBe(1);
  });

  it('gives the last use of a single-use invite to only one of two racing students', async () => {
    const h = makeHarness();
    const [ana, bea, cris] = await people(h, 'ana', 'bea', 'cris');
    const invite = await ana!.invite();
    const results = await Promise.all([bea!.accept(invite.code), cris!.accept(invite.code)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 404]);
    expect((await ana!.invites())[0]?.uses).toBe(1);
    expect(await count("coach_links WHERE status = 'active'")).toBe(1);
  });

  it('lets one student accept the same invite twice at once and keeps a single link', async () => {
    const h = makeHarness();
    const [ana, bea] = await people(h, 'ana', 'bea');
    const invite = await ana!.invite({ maxUses: 5 });
    const results = await Promise.all([bea!.accept(invite.code), bea!.accept(invite.code)]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    expect(await count('coach_links')).toBe(1);
    expect((await ana!.invites())[0]?.uses).toBe(1);
  });

  it('can link again with a new invite after the link ended', async () => {
    const h = makeHarness();
    const [ana, bea] = await people(h, 'ana', 'bea');
    const first = await link(ana!, bea!);
    expect((await bea!.call('DELETE', `/links/${first}`)).status).toBe(204);
    const second = await link(ana!, bea!);
    expect(second).not.toBe(first);
    expect(await count('coach_links')).toBe(2);
    expect((await ana!.links()).asCoach.map((l) => l.id)).toEqual([second]);
  });
});

describe('invite rate limits', () => {
  it('limits per account: the request past the limit is 429 rate_limited', async () => {
    const h = makeHarness();
    const [ana, bea] = await people(h, 'ana', 'bea');
    for (let i = 0; i < INVITE_RATE_LIMIT_PER_USER; i++) {
      expect((await bea!.call('GET', '/invites/ABCD2345')).status).toBe(404);
    }
    const limited = await bea!.call('GET', '/invites/ABCD2345');
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({ error: 'rate_limited' });
    // Even a valid code is refused, and so are accept and reject.
    const invite = await ana!.invite();
    expect((await bea!.call('GET', `/invites/${invite.code}`)).status).toBe(429);
    expect((await bea!.accept(invite.code)).status).toBe(429);
    expect((await bea!.call('POST', `/invites/${invite.code}/reject`)).status).toBe(429);
    // Other accounts are unaffected, and the window slides.
    const [cris] = await people(h, 'cris');
    expect((await cris!.call('GET', `/invites/${invite.code}`)).status).toBe(200);
    h.clock.now += 16 * 60 * 1000;
    expect((await bea!.call('GET', `/invites/${invite.code}`)).status).toBe(200);
  });

  it('limits per IP across accounts', async () => {
    const h = makeHarness();
    const names = ['a1', 'a2', 'a3', 'a4'];
    const users = await people(h, ...names);
    let sent = 0;
    for (const user of users) {
      for (let i = 0; i < 8 && sent < INVITE_RATE_LIMIT_PER_IP; i++, sent++) {
        expect((await user.call('GET', '/invites/ABCD2345', undefined, '9.9.9.9')).status).toBe(
          404,
        );
      }
    }
    expect(sent).toBe(INVITE_RATE_LIMIT_PER_IP);
    const blocked = await users[3]!.call('GET', '/invites/ABCD2345', undefined, '9.9.9.9');
    expect(blocked.status).toBe(429);
    // A different IP is fine for an account with budget left.
    expect((await users[3]!.call('GET', '/invites/ABCD2345', undefined, '8.8.8.8')).status).toBe(
      404,
    );
  });
});

describe('links', () => {
  it('lists active links on both sides, and a student can have two coaches', async () => {
    const h = makeHarness();
    const [ana, bea, cris] = await people(h, 'ana', 'bea', 'cris');
    const l1 = await link(ana!, cris!);
    const l2 = await link(bea!, cris!);
    const forCris = await cris!.links();
    expect(forCris.asCoach).toEqual([]);
    expect(forCris.asStudent.map((l) => l.id).sort()).toEqual([l1, l2].sort());
    expect(forCris.asStudent.map((l) => l.other.email).sort()).toEqual([
      'ana@example.com',
      'bea@example.com',
    ]);
    expect((await ana!.links()).asCoach.map((l) => l.other.userId)).toEqual([cris!.id]);
    expect((await ana!.links()).asStudent).toEqual([]);
    expect(await canCoach(env.DB, ana!.id, cris!.id)).toBe(true);
    expect(await canCoach(env.DB, bea!.id, cris!.id)).toBe(true);
    expect(await canCoach(env.DB, cris!.id, ana!.id)).toBe(false);
    expect(await canCoach(env.DB, ana!.id, bea!.id)).toBe(false);
  });

  it('can be ended by the coach or the student and then disappears for both', async () => {
    const h = makeHarness();
    const [ana, bea, cris] = await people(h, 'ana', 'bea', 'cris');
    const byCoach = await link(ana!, bea!);
    const byStudent = await link(ana!, cris!);
    expect((await ana!.call('DELETE', `/links/${byCoach}`)).status).toBe(204);
    expect((await cris!.call('DELETE', `/links/${byStudent}`)).status).toBe(204);
    for (const who of [ana!, bea!, cris!]) {
      expect(await who.links()).toEqual({ asCoach: [], asStudent: [] });
    }
    expect(await canCoach(env.DB, ana!.id, bea!.id)).toBe(false);
    const ended = await env.DB.prepare(
      'SELECT id, status, ended_by, ended_at FROM coach_links ORDER BY ended_by',
    ).all<{ id: string; status: string; ended_by: string; ended_at: string }>();
    expect(ended.results.map((r) => [r.status, r.ended_by]).sort()).toEqual(
      [
        ['ended', ana!.id],
        ['ended', cris!.id],
      ].sort(),
    );
    // Ending twice is a 404, like an unknown id.
    expect((await ana!.call('DELETE', `/links/${byCoach}`)).status).toBe(404);
  });

  it("does not let a third party end somebody else's link", async () => {
    const h = makeHarness();
    const [ana, bea, cris] = await people(h, 'ana', 'bea', 'cris');
    const id = await link(ana!, bea!);
    const res = await cris!.call('DELETE', `/links/${id}`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
    expect((await ana!.links()).asCoach).toHaveLength(1);
    expect((await cris!.call('DELETE', '/links/unknown')).status).toBe(404);
  });

  it('keeps the coach invites alive after a link is cut', async () => {
    const h = makeHarness();
    const [ana, bea] = await people(h, 'ana', 'bea');
    const invite = await ana!.invite({ maxUses: 5 });
    const id = ((await (await bea!.accept(invite.code)).json()) as AcceptInviteResponse).link.id;
    await ana!.call('DELETE', `/links/${id}`);
    expect((await bea!.accept(invite.code)).status).toBe(200);
  });
});

describe('releasing programs', () => {
  const OLD = '2026-12-01T10:00:00.000Z#0000@coach-dev';

  async function seed(coach: Account, other: Account, student: Account) {
    await env.DB.prepare('UPDATE users SET seq = 10 WHERE id = ?').bind(student.id).run();
    await seedRows([
      // The coach's program for the student.
      {
        entity: 'routine',
        id: 'a1',
        owner: student.id,
        author: coach.id,
        updatedAt: OLD,
        seq: 1,
        payload: { name: 'PPL', authorId: coach.id, authorName: 'Lucía' },
      },
      {
        entity: 'routineDay',
        id: 'a1:d1',
        owner: student.id,
        author: coach.id,
        updatedAt: OLD,
        seq: 2,
        payload: { name: 'Push', authorId: coach.id, authorName: 'Lucía' },
      },
      {
        entity: 'exercise',
        id: `cx:${student.id}:${coach.id}:e1`,
        owner: student.id,
        author: coach.id,
        updatedAt: OLD,
        seq: 3,
        payload: { name: 'Press', authorId: coach.id, authorName: 'Lucía' },
      },
      {
        entity: 'plannedExercise',
        id: 'a1:p1',
        owner: student.id,
        author: coach.id,
        updatedAt: OLD,
        seq: 4,
        payload: null,
      },
      // Not to be touched: student's own, another coach's, a comment by this coach, another student's.
      {
        entity: 'routine',
        id: 'own',
        owner: student.id,
        author: student.id,
        updatedAt: OLD,
        seq: 5,
        payload: { name: 'Mine', authorId: student.id },
      },
      {
        entity: 'routine',
        id: 'b1',
        owner: student.id,
        author: other.id,
        updatedAt: OLD,
        seq: 6,
        payload: { name: 'Other', authorId: other.id, authorName: 'Bea' },
      },
      {
        entity: 'workoutComment',
        id: 'c1',
        owner: student.id,
        author: coach.id,
        updatedAt: OLD,
        seq: 7,
        payload: { text: 'hi', authorId: coach.id },
      },
      {
        entity: 'routine',
        id: 'elsewhere',
        owner: other.id,
        author: coach.id,
        updatedAt: OLD,
        seq: 1,
        payload: { name: 'X', authorId: coach.id },
      },
    ]);
    await env.DB.prepare(
      `INSERT INTO program_assignments (id, coach_id, student_id, routine_id, version, created_at, updated_at)
       VALUES ('a1', ?1, ?2, 'a1', 1, 'x', 'x'), ('a2', ?1, ?3, 'a2', 1, 'x', 'x'), ('b1', ?4, ?2, 'b1', 1, 'x', 'x')`,
    )
      .bind(coach.id, student.id, other.id, other.id)
      .run();
  }

  async function row(entity: string, id: string) {
    return env.DB.prepare('SELECT * FROM sync_rows WHERE entity = ? AND id = ?')
      .bind(entity, id)
      .first<{
        author_id: string;
        payload: string | null;
        updated_at: string;
        server_seq: number;
        device_id: string;
      }>();
  }

  it('re-stamps and re-sequences only the coach rows the student owns, on cutting the link', async () => {
    const h = makeHarness();
    const [coach, other, student] = await people(h, 'coach', 'other', 'student');
    const linkId = await link(coach!, student!);
    await seed(coach!, other!, student!);

    expect((await coach!.call('DELETE', `/links/${linkId}`)).status).toBe(204);

    const released = [
      await row('routine', 'a1'),
      await row('routineDay', 'a1:d1'),
      await row('exercise', `cx:${student!.id}:${coach!.id}:e1`),
      await row('plannedExercise', 'a1:p1'),
    ];
    const seqs = released.map((r) => r!.server_seq);
    expect([...seqs].sort((a, b) => a - b)).toEqual([11, 12, 13, 14]);
    for (const r of released) {
      expect(r!.author_id).toBe(student!.id);
      expect(r!.updated_at > OLD).toBe(true);
      expect(r!.updated_at).toMatch(/^2026-12-06T12:00:00\.000Z#0000@server$/);
      expect(r!.device_id).toBe('server');
    }
    expect(JSON.parse(released[0]!.payload!)).toEqual({
      name: 'PPL',
      authorId: student!.id,
      authorName: 'Lucía',
    });
    expect(released[3]!.payload).toBeNull();
    expect(
      (
        await env.DB.prepare('SELECT seq FROM users WHERE id = ?')
          .bind(student!.id)
          .first<{ seq: number }>()
      )?.seq,
    ).toBe(14);

    // Untouched rows.
    expect((await row('routine', 'own'))!.server_seq).toBe(5);
    expect(await row('routine', 'b1')).toMatchObject({
      author_id: other!.id,
      server_seq: 6,
      updated_at: OLD,
    });
    expect(await row('workoutComment', 'c1')).toMatchObject({
      author_id: coach!.id,
      server_seq: 7,
    });
    expect(await row('routine', 'elsewhere')).toMatchObject({
      author_id: coach!.id,
      server_seq: 1,
    });

    // Assignments: only this coach's for this student.
    const left = await env.DB.prepare('SELECT id FROM program_assignments ORDER BY id').all<{
      id: string;
    }>();
    expect(left.results.map((r) => r.id)).toEqual(['a2', 'b1']);

    // A phone that last synced at seq 7 pulls exactly the released rows, now authored by the student.
    const pulled = await student!.pull(7);
    expect(pulled.changes.map((c) => c.id).sort()).toEqual(
      ['a1', 'a1:d1', 'a1:p1', `cx:${student!.id}:${coach!.id}:e1`].sort(),
    );
    for (const change of pulled.changes) {
      expect(change.payload === null || change.payload.authorId === student!.id).toBe(true);
    }
    expect(pulled.changes.find((c) => c.id === 'a1')?.payload).toMatchObject({
      authorName: 'Lucía',
    });
  });

  it('bumps the counter when the stored stamp is not behind the clock', async () => {
    const h = makeHarness();
    const [coach, other, student] = await people(h, 'coach', 'other', 'student');
    await seed(coach!, other!, student!);
    const same = new Date(START).toISOString();
    const future = new Date(START + 5000).toISOString();
    await env.DB.batch([
      env.DB.prepare(
        "UPDATE sync_rows SET updated_at = ? WHERE id = 'a1' AND entity = 'routine' AND owner_id = ?",
      ).bind(`${same}#0003@phone`, student!.id),
      env.DB.prepare("UPDATE sync_rows SET updated_at = ? WHERE id = 'a1:d1'").bind(
        `${future}#0009@phone`,
      ),
    ]);
    await releasePrograms(env.DB, coach!.id, student!.id, START);
    expect((await row('routine', 'a1'))!.updated_at).toBe(`${same}#0004@server`);
    expect((await row('routineDay', 'a1:d1'))!.updated_at).toBe(`${future}#0010@server`);
  });

  it('is idempotent and harmless with nothing to release', async () => {
    const h = makeHarness();
    const [coach, other, student] = await people(h, 'coach', 'other', 'student');
    await seed(coach!, other!, student!);
    await releasePrograms(env.DB, coach!.id, student!.id, START);
    await releasePrograms(env.DB, coach!.id, student!.id, START + 1000);
    expect(
      (
        await env.DB.prepare('SELECT seq FROM users WHERE id = ?')
          .bind(student!.id)
          .first<{ seq: number }>()
      )?.seq,
    ).toBe(14);
    await releasePrograms(env.DB, other!.id, coach!.id, START);
    expect(
      (
        await env.DB.prepare('SELECT seq FROM users WHERE id = ?')
          .bind(coach!.id)
          .first<{ seq: number }>()
      )?.seq,
    ).toBe(0);
  });
});

describe('account deletion with links', () => {
  it('deleting the coach ends their links, releases programs and keeps the student data', async () => {
    const h = makeHarness();
    const [coach, student, bea] = await people(h, 'coach', 'student', 'bea');
    await link(coach!, student!);
    await link(bea!, student!);
    const invite = await coach!.invite();
    await bea!.call('POST', `/invites/${invite.code}/reject`);
    await seedRows([
      {
        entity: 'routine',
        id: 'a1',
        owner: student!.id,
        author: coach!.id,
        updatedAt: '2026-12-01T10:00:00.000Z#0000@d',
        seq: 1,
        payload: { name: 'PPL', authorId: coach!.id, authorName: 'Lucía' },
      },
      {
        entity: 'workout',
        id: 'w1',
        owner: student!.id,
        author: student!.id,
        updatedAt: '2026-12-01T10:00:00.000Z#0000@d',
        seq: 2,
        payload: { name: 'W' },
      },
      {
        entity: 'workoutComment',
        id: 'c1',
        owner: student!.id,
        author: coach!.id,
        updatedAt: '2026-12-01T10:00:00.000Z#0000@d',
        seq: 3,
        payload: { text: 'bien', authorId: coach!.id, authorName: 'Lucía' },
      },
    ]);
    await env.DB.prepare('UPDATE users SET seq = 3 WHERE id = ?').bind(student!.id).run();
    await env.DB.prepare(
      `INSERT INTO program_assignments (id, coach_id, student_id, routine_id, version, created_at, updated_at)
       VALUES ('a1', ?, ?, 'a1', 1, 'x', 'x')`,
    )
      .bind(coach!.id, student!.id)
      .run();

    const res = await coach!.deleteAccount();
    expect(res.status).toBe(200);

    expect(await count('users WHERE id = ?', coach!.id)).toBe(0);
    expect(await count('coach_links WHERE coach_id = ?', coach!.id)).toBe(0);
    expect(await count('coach_invites WHERE coach_id = ?', coach!.id)).toBe(0);
    expect(await count('invite_responses')).toBe(1); // the student's answer to bea's invite
    expect(await count('program_assignments')).toBe(0);
    const forStudent = await student!.links();
    expect(forStudent.asStudent.map((l) => l.other.userId)).toEqual([bea!.id]);

    // Student data intact; the program is theirs now; the comment stays with the coach's name.
    const pulled = await student!.pull(0);
    const byId = new Map(pulled.changes.map((c) => [c.id, c]));
    expect(byId.get('w1')?.payload).toEqual({ name: 'W' });
    expect(byId.get('a1')?.payload).toEqual({
      name: 'PPL',
      authorId: student!.id,
      authorName: 'Lucía',
    });
    expect(byId.get('a1')!.serverSeq).toBeGreaterThan(3);
    expect(byId.get('c1')?.payload).toMatchObject({ authorId: coach!.id, authorName: 'Lucía' });
    expect((await row('routine', 'a1'))?.author_id).toBe(student!.id);
  });

  it('deleting the student removes their links and responses and empties the coach lists', async () => {
    const h = makeHarness();
    const [coach, student, bea] = await people(h, 'coach', 'student', 'bea');
    await link(coach!, student!);
    await link(coach!, bea!);
    const invite = await coach!.invite({ maxUses: 5 });
    await student!.call('POST', `/invites/${invite.code}/reject`);
    await seedRows([
      {
        entity: 'routine',
        id: 'a1',
        owner: student!.id,
        author: coach!.id,
        updatedAt: '2026-12-01T10:00:00.000Z#0000@d',
        seq: 1,
      },
    ]);

    expect((await student!.deleteAccount()).status).toBe(200);

    expect(await count('users WHERE id = ?', student!.id)).toBe(0);
    expect(await count('coach_links WHERE student_id = ?', student!.id)).toBe(0);
    expect(await count('invite_responses')).toBe(1); // bea's answer to the coach's invite
    expect(await count('program_assignments')).toBe(0);
    expect(await count('sync_rows WHERE owner_id = ?', student!.id)).toBe(0);
    expect((await coach!.links()).asCoach.map((l) => l.other.userId)).toEqual([bea!.id]);
    expect(await canCoach(env.DB, coach!.id, student!.id)).toBe(false);
    // The coach's invites survive (one per link plus the extra one).
    expect(await coach!.invites()).toHaveLength(3);
  });
});

async function row(entity: string, id: string) {
  return env.DB.prepare('SELECT author_id FROM sync_rows WHERE entity = ? AND id = ?')
    .bind(entity, id)
    .first<{ author_id: string }>();
}
