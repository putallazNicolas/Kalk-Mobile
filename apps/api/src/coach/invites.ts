import {
  INVITE_CODE_ALPHABET,
  INVITE_CODE_LENGTH,
  INVITE_LABEL_MAX_LENGTH,
  INVITE_RATE_LIMIT_PER_IP,
  INVITE_RATE_LIMIT_PER_USER,
  INVITE_TTL_HOURS,
  formatInviteCode,
  inviteLinkCode,
  normalizeInviteCode,
  type AcceptInviteResponse,
  type ApiErrorCode,
  type CoachInvite,
  type CoachInvitesResponse,
  type CreateInviteResponse,
  type InvitePreview,
  type InviteStatus,
  type InviteStatusResponse,
} from '@gym/core';
import type { Context } from 'hono';
import { Hono } from 'hono';
import { overLimit, requireAuth, type AppEnv, type Deps } from '../auth';
import { linkSelect, NAME_SQL, toCoachLink } from './links';

const HOUR_MS = 60 * 60 * 1000;
/** Retries if a freshly generated code collides with a live one (32^4 codes: rare, but a pilot of many coaches can hit it). */
const CODE_ATTEMPTS = 8;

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

type Ctx = Context<AppEnv>;

function error(status: 400 | 404 | 429, code: ApiErrorCode) {
  return Response.json({ error: code }, { status });
}

interface InviteRow {
  id: string;
  label: string | null;
  code: string;
  status: 'pending' | 'accepted' | 'rejected' | 'revoked';
  expires_at: string;
  responded_at: string | null;
  created_at: string;
}

const INVITE_COLUMNS = 'id, label, code, status, expires_at, responded_at, created_at';

function toInvite(env: Env, r: InviteRow, nowIso: string): CoachInvite {
  const status: InviteStatus =
    r.status === 'pending' && r.expires_at <= nowIso ? 'expired' : r.status;
  return {
    id: r.id,
    ...(r.label === null ? {} : { label: r.label }),
    code: formatInviteCode(r.code),
    url: `${env.SITE_URL.replace(/\/+$/, '')}/i/${inviteLinkCode(r.code)}`,
    status,
    expiresAt: r.expires_at,
    createdAt: r.created_at,
    ...(r.responded_at === null ? {} : { respondedAt: r.responded_at }),
  };
}

/**
 * Inserts a pending invite with a code no live invite has (the partial unique index decides: a
 * collision inserts nothing and the next code is tried). `revokeId` is revoked in the same batch,
 * only if the new one went in.
 */
async function createInvite(
  env: Env,
  coachId: string,
  label: string | null,
  nowMs: number,
  revokeId?: string,
): Promise<CoachInvite | null> {
  const db = env.DB;
  const id = crypto.randomUUID();
  const createdAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + INVITE_TTL_HOURS * HOUR_MS).toISOString();
  for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt++) {
    const code = generateInviteCode();
    const results = await db.batch([
      db
        .prepare(
          `INSERT OR IGNORE INTO coach_invites (id, coach_id, label, code, status, expires_at, created_at)
           VALUES (?, ?, ?, ?, 'pending', ?, ?)`,
        )
        .bind(id, coachId, label, code, expiresAt, createdAt),
      db
        .prepare(
          `UPDATE coach_invites SET status = 'revoked'
           WHERE id = ?1 AND status = 'pending' AND EXISTS (SELECT 1 FROM coach_invites WHERE id = ?2)`,
        )
        .bind(revokeId ?? '', id),
    ]);
    if (results[0]?.meta.changes === 0) continue;
    return toInvite(
      env,
      {
        id,
        label,
        code,
        status: 'pending',
        expires_at: expiresAt,
        responded_at: null,
        created_at: createdAt,
      },
      createdAt,
    );
  }
  return null;
}

export function inviteRoutes(deps: Deps): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  const clock = () => (deps.now ?? Date.now)();
  const ipOf = (c: Ctx) => c.req.header('CF-Connecting-IP') ?? 'unknown';

  // GET /invites/:code/status: public (the site's /i/ page), per-IP limit, says nothing but "valid".
  // Registered before the auth middleware below: it answers without calling next().
  routes.get('/invites/:code/status', async (c) => {
    const nowMs = clock();
    if (await overLimit(c.env.DB, `invite-ip:${ipOf(c)}`, INVITE_RATE_LIMIT_PER_IP, nowMs)) {
      return error(429, 'rate_limited');
    }
    const code = normalizeInviteCode(c.req.param('code'));
    const row = code
      ? await c.env.DB.prepare(
          `SELECT 1 AS ok FROM coach_invites WHERE code = ? AND status = 'pending' AND expires_at > ?`,
        )
          .bind(code, new Date(nowMs).toISOString())
          .first()
      : null;
    return c.json({ valid: row !== null } satisfies InviteStatusResponse);
  });

  routes.use('/coach/invites', requireAuth(deps));
  routes.use('/coach/invites/*', requireAuth(deps));
  routes.use('/invites/*', requireAuth(deps));

  /** Optional label: trimmed, up to INVITE_LABEL_MAX_LENGTH; blank means none. `undefined` = invalid. */
  async function readLabel(c: Ctx): Promise<string | null | undefined> {
    const text = await c.req.text();
    if (text.trim() === '') return null;
    try {
      const body: unknown = JSON.parse(text);
      if (typeof body !== 'object' || body === null || Array.isArray(body)) return undefined;
      const label = (body as Record<string, unknown>).label;
      if (label === undefined || label === null) return null;
      if (typeof label !== 'string') return undefined;
      const trimmed = label.trim();
      if (trimmed.length > INVITE_LABEL_MAX_LENGTH) return undefined;
      return trimmed === '' ? null : trimmed;
    } catch {
      return undefined;
    }
  }

  // POST /coach/invites
  routes.post('/coach/invites', async (c) => {
    const label = await readLabel(c);
    if (label === undefined) return error(400, 'invalid_request');
    const invite = await createInvite(c.env, c.var.user.id, label, clock());
    if (!invite) return c.json({ error: 'unexpected' }, 500);
    return c.json(invite satisfies CreateInviteResponse, 201);
  });

  // GET /coach/invites: the caller's own, newest first.
  routes.get('/coach/invites', async (c) => {
    const { results } = await c.env.DB.prepare(
      `SELECT ${INVITE_COLUMNS} FROM coach_invites WHERE coach_id = ?
       ORDER BY created_at DESC, id LIMIT 200`,
    )
      .bind(c.var.user.id)
      .all<InviteRow>();
    const nowIso = new Date(clock()).toISOString();
    return c.json({
      invites: results.map((r) => toInvite(c.env, r, nowIso)),
    } satisfies CoachInvitesResponse);
  });

  // POST /coach/invites/:id/renew: a new code for the same person; the old one is revoked.
  routes.post('/coach/invites/:id/renew', async (c) => {
    const old = await c.env.DB.prepare(
      `SELECT label, status FROM coach_invites WHERE id = ? AND coach_id = ?`,
    )
      .bind(c.req.param('id'), c.var.user.id)
      .first<{ label: string | null; status: InviteRow['status'] }>();
    // Only pending (live or expired) and cancelled ones; answered invites are done.
    if (!old || old.status === 'accepted' || old.status === 'rejected') {
      return error(404, 'not_found');
    }
    const invite = await createInvite(c.env, c.var.user.id, old.label, clock(), c.req.param('id'));
    if (!invite) return c.json({ error: 'unexpected' }, 500);
    return c.json(invite satisfies CreateInviteResponse, 201);
  });

  // DELETE /coach/invites/:id: cancels a pending one. Anything else (or somebody else's) is a 404.
  routes.delete('/coach/invites/:id', async (c) => {
    const res = await c.env.DB.prepare(
      `UPDATE coach_invites SET status = 'revoked'
       WHERE id = ? AND coach_id = ? AND status = 'pending'`,
    )
      .bind(c.req.param('id'), c.var.user.id)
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
    const byUser = await overLimit(
      c.env.DB,
      `invite-user:${c.var.user.id}`,
      INVITE_RATE_LIMIT_PER_USER,
      nowMs,
    );
    const byIp = await overLimit(c.env.DB, `invite-ip:${ipOf(c)}`, INVITE_RATE_LIMIT_PER_IP, nowMs);
    if (byUser || byIp) return error(429, 'rate_limited');

    const code = normalizeInviteCode(c.req.param('code') ?? '');
    if (!code) return error(404, 'not_found');
    const row = await c.env.DB.prepare(
      `SELECT i.id, i.coach_id, i.expires_at, ${NAME_SQL('u')} AS coach_name
       FROM coach_invites i JOIN users u ON u.id = i.coach_id
       WHERE i.code = ? AND i.status = 'pending' AND i.expires_at > ?`,
    )
      .bind(code, new Date(nowMs).toISOString())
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

  const markAccepted = (c: Ctx, inviteId: string, nowIso: string) =>
    c.env.DB.prepare(
      `UPDATE coach_invites SET status = 'accepted', responded_at = ?
       WHERE id = ? AND status = 'pending'`,
    ).bind(nowIso, inviteId);

  // POST /invites/:code/accept {"consent": true}
  routes.post('/invites/:code/accept', async (c) => {
    const found = await findInvite(c);
    if (found instanceof Response) return found;
    const me = c.var.user.id;
    if (found.coachId === me) return error(400, 'invalid_request');
    let consent: unknown;
    try {
      consent = ((await c.req.json()) as { consent?: unknown } | null)?.consent;
    } catch {
      consent = undefined;
    }
    if (consent !== true) return error(400, 'invalid_request');

    const db = c.env.DB;
    const nowIso = new Date(clock()).toISOString();
    // Already linked: hand back the link; the invite counts as used.
    const existing = await activeLink(c, found.coachId);
    if (existing) {
      await markAccepted(c, found.id, nowIso).run();
      return c.json({ link: existing } satisfies AcceptInviteResponse);
    }

    const linkId = crypto.randomUUID();
    let batch;
    try {
      // One atomic batch. The link goes in only while the invite is still pending and the invite is
      // only closed if the link went in, so two students racing for one code cannot both get it.
      batch = await db.batch([
        db
          .prepare(
            `INSERT INTO coach_links (id, coach_id, student_id, status, invite_id, created_at, consent_at)
             SELECT ?1, ?2, ?3, 'active', ?4, ?5, ?5
             WHERE (SELECT status = 'pending' AND expires_at > ?5 FROM coach_invites WHERE id = ?4)`,
          )
          .bind(linkId, found.coachId, me, found.id, nowIso),
        db
          .prepare(
            `UPDATE coach_invites SET status = 'accepted', responded_at = ?1
             WHERE id = ?2 AND status = 'pending' AND expires_at > ?1
               AND EXISTS (SELECT 1 FROM coach_links WHERE id = ?3)
             RETURNING id`,
          )
          .bind(nowIso, found.id, linkId),
      ]);
    } catch {
      // The unique "one active link per pair" fired: a parallel accept won. Same answer as above.
      const raced = await activeLink(c, found.coachId);
      if (raced) {
        await markAccepted(c, found.id, nowIso).run();
        return c.json({ link: raced } satisfies AcceptInviteResponse);
      }
      throw new Error('accept failed');
    }
    // Lost the invite to somebody else, unless a parallel accept of ours made the link.
    const link = await activeLink(c, found.coachId);
    if (!link || (batch[1]?.results.length ?? 0) === 0) {
      return link ? c.json({ link } satisfies AcceptInviteResponse) : error(404, 'not_found');
    }
    return c.json({ link } satisfies AcceptInviteResponse);
  });

  // POST /invites/:code/reject: closes the invite (one person, one answer).
  routes.post('/invites/:code/reject', async (c) => {
    const found = await findInvite(c);
    if (found instanceof Response) return found;
    if (found.coachId === c.var.user.id) return error(400, 'invalid_request');
    const nowIso = new Date(clock()).toISOString();
    await c.env.DB.prepare(
      `UPDATE coach_invites SET status = 'rejected', responded_at = ?1
       WHERE id = ?2 AND status = 'pending' AND expires_at > ?1`,
    )
      .bind(nowIso, found.id)
      .run();
    return c.body(null, 204);
  });

  return routes;
}
