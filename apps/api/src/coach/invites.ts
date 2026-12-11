import {
  INVITE_CODE_ALPHABET,
  INVITE_CODE_LENGTH,
  INVITE_DEFAULT_TTL_DAYS,
  INVITE_MAX_TTL_DAYS,
  INVITE_MAX_USES,
  INVITE_RATE_LIMIT_PER_IP,
  INVITE_RATE_LIMIT_PER_USER,
  formatInviteCode,
  normalizeInviteCode,
  type AcceptInviteResponse,
  type ApiErrorCode,
  type CoachInvite,
  type CoachInvitesResponse,
  type CreateInviteResponse,
  type InvitePreview,
} from '@gym/core';
import type { Context } from 'hono';
import { Hono } from 'hono';
import { overLimit, readJson, requireAuth, type AppEnv, type Deps } from '../auth';
import { hmacHex } from '../crypto';
import { NAME_SQL, linkSelect, toCoachLink } from './links';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Retries if a freshly generated code collides with a stored one (31^8 codes: practically never). */
const CODE_ATTEMPTS = 5;

/** A uniformly random code over the alphabet (rejection sampling: no modulo bias). */
export function generateInviteCode(): string {
  const size = INVITE_CODE_ALPHABET.length;
  const limit = 256 - (256 % size);
  const buf = new Uint8Array(1);
  let code = '';
  while (code.length < INVITE_CODE_LENGTH) {
    crypto.getRandomValues(buf);
    const n = buf[0] ?? 0;
    if (n >= limit) continue;
    code += INVITE_CODE_ALPHABET[n % size];
  }
  return code;
}

/**
 * Only this hash is stored. HMAC with AUTH_SECRET instead of a bare SHA-256: a code has ~39 bits, so
 * an unkeyed hash of a leaked table could be brute-forced offline; the keyed one cannot without the
 * secret, which lives outside the database. (Rotating AUTH_SECRET invalidates open invites.)
 */
function hashCode(env: Env, code: string): Promise<string> {
  return hmacHex(env.AUTH_SECRET, `invite:${code}`);
}

type Ctx = Context<AppEnv>;

function error(status: 400 | 404 | 429, code: ApiErrorCode) {
  return Response.json({ error: code }, { status });
}

interface InviteRow {
  id: string;
  max_uses: number;
  uses: number;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
  accepted: number;
  rejected: number;
}

function toInvite(r: InviteRow): CoachInvite {
  return {
    id: r.id,
    maxUses: r.max_uses,
    uses: r.uses,
    expiresAt: r.expires_at,
    ...(r.revoked_at === null ? {} : { revokedAt: r.revoked_at }),
    createdAt: r.created_at,
    accepted: r.accepted,
    rejected: r.rejected,
  };
}

const INVITE_SELECT = `SELECT i.id, i.max_uses, i.uses, i.expires_at, i.revoked_at, i.created_at,
    (SELECT COUNT(*) FROM invite_responses r WHERE r.invite_id = i.id AND r.response = 'accepted') AS accepted,
    (SELECT COUNT(*) FROM invite_responses r WHERE r.invite_id = i.id AND r.response = 'rejected') AS rejected
  FROM coach_invites i`;

/** True when a positive integer in [1, max]. */
function inRange(value: unknown, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= max;
}

export function inviteRoutes(deps: Deps): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  const clock = () => (deps.now ?? Date.now)();
  routes.use('/coach/invites', requireAuth(deps));
  routes.use('/coach/invites/*', requireAuth(deps));
  routes.use('/invites/*', requireAuth(deps));

  // POST /coach/invites
  routes.post('/coach/invites', async (c) => {
    // An empty body means "all defaults"; anything else must be a JSON object.
    const text = await c.req.text();
    let body: Record<string, unknown> = {};
    if (text.trim() !== '') {
      try {
        const parsed: unknown = JSON.parse(text);
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
          throw new Error();
        body = parsed as Record<string, unknown>;
      } catch {
        return error(400, 'invalid_request');
      }
    }
    const maxUses = body.maxUses ?? 1;
    const days = body.expiresInDays ?? INVITE_DEFAULT_TTL_DAYS;
    if (!inRange(maxUses, INVITE_MAX_USES) || !inRange(days, INVITE_MAX_TTL_DAYS)) {
      return error(400, 'invalid_request');
    }

    const nowMs = clock();
    const id = crypto.randomUUID();
    const createdAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + days * DAY_MS).toISOString();
    for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt++) {
      const code = generateInviteCode();
      const inserted = await c.env.DB.prepare(
        `INSERT OR IGNORE INTO coach_invites (id, coach_id, code_hash, max_uses, uses, expires_at, created_at)
         VALUES (?, ?, ?, ?, 0, ?, ?)`,
      )
        .bind(id, c.var.user.id, await hashCode(c.env, code), maxUses, expiresAt, createdAt)
        .run();
      if (inserted.meta.changes === 0) continue;
      const site = c.env.SITE_URL.replace(/\/+$/, '');
      return c.json(
        {
          id,
          maxUses,
          uses: 0,
          expiresAt,
          createdAt,
          accepted: 0,
          rejected: 0,
          code: formatInviteCode(code),
          url: `${site}/i/${code}`,
        } satisfies CreateInviteResponse,
        201,
      );
    }
    return c.json({ error: 'unexpected' }, 500);
  });

  // GET /coach/invites: the caller's own, newest first, without codes.
  routes.get('/coach/invites', async (c) => {
    const { results } = await c.env.DB.prepare(
      `${INVITE_SELECT} WHERE i.coach_id = ? ORDER BY i.created_at DESC, i.id LIMIT 200`,
    )
      .bind(c.var.user.id)
      .all<InviteRow>();
    return c.json({ invites: results.map(toInvite) } satisfies CoachInvitesResponse);
  });

  // DELETE /coach/invites/:id: revoke (idempotent). Somebody else's invite is a plain 404.
  routes.delete('/coach/invites/:id', async (c) => {
    const res = await c.env.DB.prepare(
      'UPDATE coach_invites SET revoked_at = COALESCE(revoked_at, ?) WHERE id = ? AND coach_id = ?',
    )
      .bind(new Date(clock()).toISOString(), c.req.param('id'), c.var.user.id)
      .run();
    return res.meta.changes === 0 ? error(404, 'not_found') : c.body(null, 204);
  });

  interface Found {
    id: string;
    coachId: string;
    coachName: string;
    expiresAt: string;
  }

  /**
   * The shared start of preview, accept and reject: counts the request against the per-user and
   * per-IP limits, then finds a live invite. Anything wrong with the code is the same 404.
   */
  async function findInvite(c: Ctx): Promise<Found | Response> {
    const nowMs = clock();
    const ip = c.req.header('CF-Connecting-IP') ?? 'unknown';
    const byUser = await overLimit(
      c.env.DB,
      `invite-user:${c.var.user.id}`,
      INVITE_RATE_LIMIT_PER_USER,
      nowMs,
    );
    const byIp = await overLimit(c.env.DB, `invite-ip:${ip}`, INVITE_RATE_LIMIT_PER_IP, nowMs);
    if (byUser || byIp) return error(429, 'rate_limited');

    const code = normalizeInviteCode(c.req.param('code') ?? '');
    if (!code) return error(404, 'not_found');
    const row = await c.env.DB.prepare(
      `SELECT i.id, i.coach_id, i.expires_at, ${NAME_SQL('u')} AS coach_name
       FROM coach_invites i JOIN users u ON u.id = i.coach_id
       WHERE i.code_hash = ? AND i.revoked_at IS NULL AND i.expires_at > ? AND i.uses < i.max_uses`,
    )
      .bind(await hashCode(c.env, code), new Date(nowMs).toISOString())
      .first<{ id: string; coach_id: string; expires_at: string; coach_name: string }>();
    if (!row) return error(404, 'not_found');
    return {
      id: row.id,
      coachId: row.coach_id,
      coachName: row.coach_name,
      expiresAt: row.expires_at,
    };
  }

  // GET /invites/:code
  routes.get('/invites/:code', async (c) => {
    const found = await findInvite(c);
    if (found instanceof Response) return found;
    return c.json({
      coach: { displayName: found.coachName },
      expiresAt: found.expiresAt,
    } satisfies InvitePreview);
  });

  /** The student's link with this coach, if active. */
  async function activeLink(c: Ctx, coachId: string) {
    const row = await c.env.DB.prepare(
      `${linkSelect('student')} WHERE l.coach_id = ? AND l.student_id = ? AND l.status = 'active'`,
    )
      .bind(coachId, c.var.user.id)
      .first<Parameters<typeof toCoachLink>[0]>();
    return row ? toCoachLink(row) : null;
  }

  // POST /invites/:code/accept
  routes.post('/invites/:code/accept', async (c) => {
    const found = await findInvite(c);
    if (found instanceof Response) return found;
    const me = c.var.user.id;
    if (found.coachId === me) return error(400, 'invalid_request');

    // Already linked: hand back the link, spend nothing.
    const existing = await activeLink(c, found.coachId);
    if (existing) return c.json({ link: existing } satisfies AcceptInviteResponse);

    const db = c.env.DB;
    const nowIso = new Date(clock()).toISOString();
    const linkId = crypto.randomUUID();
    const live = `(SELECT uses < max_uses AND revoked_at IS NULL AND expires_at > ?3 FROM coach_invites WHERE id = ?4)`;
    let batch;
    try {
      // One atomic batch. The link is only inserted while a use is still left, and the use is only
      // counted if the link went in, so two students racing for the last use cannot both get it.
      batch = await db.batch([
        db
          .prepare(
            `INSERT INTO coach_links (id, coach_id, student_id, status, invite_id, created_at)
             SELECT ?1, ?2, ?5, 'active', ?4, ?3 WHERE ${live}`,
          )
          .bind(linkId, found.coachId, nowIso, found.id, me),
        db
          .prepare(
            `UPDATE coach_invites SET uses = uses + 1
             WHERE id = ?1 AND uses < max_uses AND revoked_at IS NULL AND expires_at > ?2
               AND EXISTS (SELECT 1 FROM coach_links WHERE id = ?3)
             RETURNING id`,
          )
          .bind(found.id, nowIso, linkId),
        db
          .prepare(
            `INSERT INTO invite_responses (invite_id, student_id, response, at)
             SELECT ?1, ?2, 'accepted', ?3 WHERE EXISTS (SELECT 1 FROM coach_links WHERE id = ?4)
             ON CONFLICT (invite_id, student_id) DO UPDATE SET response = 'accepted', at = excluded.at`,
          )
          .bind(found.id, me, nowIso, linkId),
      ]);
    } catch {
      // The unique "one active link per pair" fired: a parallel accept won. Same answer as above.
      const raced = await activeLink(c, found.coachId);
      if (raced) return c.json({ link: raced } satisfies AcceptInviteResponse);
      throw new Error('accept failed');
    }
    if ((batch[1]?.results.length ?? 0) === 0) return error(404, 'not_found');
    const link = await activeLink(c, found.coachId);
    if (!link) return error(404, 'not_found');
    return c.json({ link } satisfies AcceptInviteResponse);
  });

  // POST /invites/:code/reject: records it (once; never overwrites an acceptance). Spends no use.
  routes.post('/invites/:code/reject', async (c) => {
    const found = await findInvite(c);
    if (found instanceof Response) return found;
    if (found.coachId === c.var.user.id) return error(400, 'invalid_request');
    await c.env.DB.prepare(
      `INSERT INTO invite_responses (invite_id, student_id, response, at) VALUES (?, ?, 'rejected', ?)
       ON CONFLICT (invite_id, student_id) DO NOTHING`,
    )
      .bind(found.id, c.var.user.id, new Date(clock()).toISOString())
      .run();
    return c.body(null, 204);
  });

  return routes;
}
