import {
  ACCESS_TOKEN_TTL_MS,
  LOGIN_CODE_LENGTH,
  LOGIN_CODE_MAX_ATTEMPTS,
  LOGIN_CODE_TTL_MS,
  RATE_LIMIT_PER_EMAIL,
  RATE_LIMIT_PER_IP,
  RATE_LIMIT_WINDOW_MS,
  REFRESH_TOKEN_TTL_MS,
  type ApiErrorCode,
  type AuthCodeFailure,
  type AuthCodeResponse,
  type AuthLocale,
  type AuthSession,
  type AuthVerifyError,
} from '@gym/core';
import type { Context, MiddlewareHandler } from 'hono';
import { Hono } from 'hono';
import { hmacHex, randomDigits, randomToken, timingSafeEqual } from './crypto';
import { removeCoachingData } from './coach/release';
import { cloudflareEmailSender, logEmailSender, type EmailSender } from './email';

export interface Deps {
  /** Replaces the mode-based sender (tests). */
  emailSender?: EmailSender;
  /** Clock in ms since epoch (tests). */
  now?: () => number;
}

export interface AuthedUser {
  id: string;
  email: string;
  sessionId: string;
}

export type AppEnv = { Bindings: Env; Variables: { user: AuthedUser } };
type Ctx = Context<AppEnv>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_EMAIL_LENGTH = 254;
const MAX_DEVICE_ID_LENGTH = 100;

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const email = raw.trim().toLowerCase();
  return email.length <= MAX_EMAIL_LENGTH && EMAIL_RE.test(email) ? email : null;
}

function fail(c: Ctx, status: 400 | 401, error: ApiErrorCode) {
  return c.json({ error }, status);
}

/** 400 of /auth/verify (AuthVerifyError): only whoever asked for the code sees the reason. */
function codeFailure(c: Ctx, reason: AuthCodeFailure, attemptsLeft?: number) {
  const body: AuthVerifyError = {
    error: 'invalid_code',
    reason,
    ...(attemptsLeft === undefined ? {} : { attemptsLeft }),
  };
  return c.json(body, 400);
}

export async function readJson(c: Ctx): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await c.req.json();
    return typeof body === 'object' && body !== null && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Counts one hit on `key` in a fixed window (atomic upsert) and says whether the limit was passed. */
export async function overLimit(
  db: D1Database,
  key: string,
  limit: number,
  nowMs: number,
): Promise<boolean> {
  const now = new Date(nowMs).toISOString();
  const cutoff = new Date(nowMs - RATE_LIMIT_WINDOW_MS).toISOString();
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, 1)
       ON CONFLICT (key) DO UPDATE SET
         window_start = CASE WHEN window_start <= ?3 THEN ?2 ELSE window_start END,
         count = CASE WHEN window_start <= ?3 THEN 1 ELSE count + 1 END
       RETURNING count`,
    )
    .bind(key, now, cutoff)
    .first<{ count: number }>();
  return (row?.count ?? 0) > limit;
}

function senderFor(env: Env, deps: Deps): EmailSender {
  if (deps.emailSender) return deps.emailSender;
  if (env.EMAIL_MODE === 'send') return cloudflareEmailSender(env.EMAIL, env.EMAIL_FROM);
  return logEmailSender;
}

function isTestEmail(env: Env, email: string): boolean {
  return env.TEST_EMAILS.split(',')
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e !== '')
    .includes(email);
}

async function issueSession(
  env: Env,
  nowMs: number,
  user: { id: string; email: string },
  familyId: string,
): Promise<AuthSession> {
  const accessToken = randomToken();
  const refreshToken = randomToken();
  const accessExpiresAt = new Date(nowMs + ACCESS_TOKEN_TTL_MS).toISOString();
  const refreshExpiresAt = new Date(nowMs + REFRESH_TOKEN_TTL_MS).toISOString();
  await env.DB.prepare(
    `INSERT INTO sessions (id, user_id, refresh_hash, access_hash, access_expires_at,
       refresh_expires_at, family_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      crypto.randomUUID(),
      user.id,
      await hmacHex(env.AUTH_SECRET, refreshToken),
      await hmacHex(env.AUTH_SECRET, accessToken),
      accessExpiresAt,
      refreshExpiresAt,
      familyId,
      new Date(nowMs).toISOString(),
    )
    .run();
  return { accessToken, refreshToken, accessExpiresAt, refreshExpiresAt, user };
}

/** Bearer access token -> `c.var.user`. Revoked and expired tokens get the same 401. */
export function requireAuth(deps: Deps): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const header = c.req.header('Authorization') ?? '';
    const match = /^Bearer (\S+)$/.exec(header);
    if (!match?.[1]) return fail(c, 401, 'unauthorized');
    const nowIso = new Date((deps.now ?? Date.now)()).toISOString();
    const row = await c.env.DB.prepare(
      `SELECT s.id AS sessionId, u.id AS id, u.email AS email
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.access_hash = ? AND s.revoked_at IS NULL AND s.access_expires_at > ?`,
    )
      .bind(await hmacHex(c.env.AUTH_SECRET, match[1]), nowIso)
      .first<AuthedUser>();
    if (!row) return fail(c, 401, 'unauthorized');
    c.set('user', row);
    await next();
  };
}

export function authRoutes(deps: Deps): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  const clock = () => (deps.now ?? Date.now)();

  // POST /auth/code: always the same neutral 200, whatever happens behind it.
  routes.post('/auth/code', async (c) => {
    const body = await readJson(c);
    const email = normalizeEmail(body?.email);
    if (!email) return fail(c, 400, 'invalid_request');
    const locale: AuthLocale = body?.locale === 'en' ? 'en' : 'es';
    const nowMs = clock();
    const ip = c.req.header('CF-Connecting-IP') ?? 'unknown';

    const limitedByEmail = await overLimit(c.env.DB, `email:${email}`, RATE_LIMIT_PER_EMAIL, nowMs);
    const limitedByIp = await overLimit(c.env.DB, `ip:${ip}`, RATE_LIMIT_PER_IP, nowMs);
    if (limitedByEmail || limitedByIp) return c.json({ ok: true } satisfies AuthCodeResponse);

    const code = randomDigits(LOGIN_CODE_LENGTH);
    await c.env.DB.prepare(
      `INSERT INTO login_codes (email, code_hash, expires_at, attempts, created_at)
       VALUES (?1, ?2, ?3, 0, ?4)
       ON CONFLICT (email) DO UPDATE SET code_hash = ?2, expires_at = ?3, attempts = 0, created_at = ?4`,
    )
      .bind(
        email,
        await hmacHex(c.env.AUTH_SECRET, email + code),
        new Date(nowMs + LOGIN_CODE_TTL_MS).toISOString(),
        new Date(nowMs).toISOString(),
      )
      .run();

    if (c.env.EMAIL_MODE === 'reveal' && isTestEmail(c.env, email)) {
      c.header('X-Kalk-Test-Mode', '1');
      return c.json({ ok: true, testMode: true, code } satisfies AuthCodeResponse);
    }
    try {
      await senderFor(c.env, deps).sendLoginCode({ to: email, locale, code });
    } catch (error) {
      // Neutral on purpose: a send failure must not tell anyone anything. Never log the code here.
      console.error('login email failed', error instanceof Error ? error.message : 'unknown');
    }
    return c.json({ ok: true } satisfies AuthCodeResponse);
  });

  // POST /auth/verify
  routes.post('/auth/verify', async (c) => {
    const body = await readJson(c);
    const email = normalizeEmail(body?.email);
    const deviceId = body?.deviceId;
    if (
      !email ||
      typeof deviceId !== 'string' ||
      deviceId === '' ||
      deviceId.length > MAX_DEVICE_ID_LENGTH
    ) {
      return fail(c, 400, 'invalid_request');
    }
    const code = typeof body?.code === 'string' ? body.code.trim() : '';
    const nowMs = clock();
    const db = c.env.DB;

    const stored = await db
      .prepare('SELECT code_hash, expires_at, attempts FROM login_codes WHERE email = ?')
      .bind(email)
      .first<{ code_hash: string; expires_at: string; attempts: number }>();
    if (!stored) return codeFailure(c, 'expired');
    if (stored.expires_at <= new Date(nowMs).toISOString()) {
      await db.prepare('DELETE FROM login_codes WHERE email = ?').bind(email).run();
      return codeFailure(c, 'expired');
    }

    const candidate = await hmacHex(c.env.AUTH_SECRET, email + code);
    if (!timingSafeEqual(candidate, stored.code_hash)) {
      const row = await db
        .prepare(
          'UPDATE login_codes SET attempts = attempts + 1 WHERE email = ? RETURNING attempts',
        )
        .bind(email)
        .first<{ attempts: number }>();
      // No row back: the code was deleted meanwhile (used, expired or locked by another request).
      if (!row) return codeFailure(c, 'expired');
      if (row.attempts >= LOGIN_CODE_MAX_ATTEMPTS) {
        await db.prepare('DELETE FROM login_codes WHERE email = ?').bind(email).run();
        return codeFailure(c, 'tooManyAttempts');
      }
      return codeFailure(c, 'wrong', LOGIN_CODE_MAX_ATTEMPTS - row.attempts);
    }

    // Consume the code atomically: two concurrent correct verifies cannot both win.
    const consumed = await db
      .prepare('DELETE FROM login_codes WHERE email = ? AND code_hash = ? RETURNING email')
      .bind(email, stored.code_hash)
      .first();
    if (!consumed) return codeFailure(c, 'expired');

    const nowIso = new Date(nowMs).toISOString();
    const newUserId = crypto.randomUUID();
    await db.batch([
      db
        .prepare('INSERT OR IGNORE INTO users (id, email, created_at) VALUES (?, ?, ?)')
        .bind(newUserId, email, nowIso),
      db
        .prepare(
          `INSERT OR IGNORE INTO identities (id, user_id, provider, subject, email, created_at)
           SELECT ?, id, 'email', ?, ?, ? FROM users WHERE email = ?`,
        )
        .bind(crypto.randomUUID(), email, email, nowIso, email),
    ]);
    const user = await db
      .prepare('SELECT id, email FROM users WHERE email = ?')
      .bind(email)
      .first<{ id: string; email: string }>();
    if (!user) return c.json({ error: 'unexpected' }, 500);
    return c.json(await issueSession(c.env, nowMs, user, crypto.randomUUID()));
  });

  // POST /auth/refresh: rotates; a refresh token used twice revokes the whole family.
  routes.post('/auth/refresh', async (c) => {
    const body = await readJson(c);
    const token = body?.refreshToken;
    if (typeof token !== 'string' || token === '') return fail(c, 400, 'invalid_request');
    const nowMs = clock();
    const nowIso = new Date(nowMs).toISOString();
    const db = c.env.DB;
    const session = await db
      .prepare(
        `SELECT s.id, s.family_id, s.revoked_at, s.refresh_expires_at, u.id AS user_id, u.email
         FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.refresh_hash = ?`,
      )
      .bind(await hmacHex(c.env.AUTH_SECRET, token))
      .first<{
        id: string;
        family_id: string;
        revoked_at: string | null;
        refresh_expires_at: string;
        user_id: string;
        email: string;
      }>();
    if (!session) return fail(c, 401, 'invalid_refresh');

    const revokeFamily = () =>
      db
        .prepare('UPDATE sessions SET revoked_at = ? WHERE family_id = ? AND revoked_at IS NULL')
        .bind(nowIso, session.family_id)
        .run();
    if (session.revoked_at !== null) {
      await revokeFamily();
      return fail(c, 401, 'invalid_refresh');
    }
    if (session.refresh_expires_at <= nowIso) return fail(c, 401, 'invalid_refresh');

    const claimed = await db
      .prepare(
        'UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL RETURNING id',
      )
      .bind(nowIso, session.id)
      .first();
    if (!claimed) {
      await revokeFamily();
      return fail(c, 401, 'invalid_refresh');
    }
    return c.json(
      await issueSession(
        c.env,
        nowMs,
        { id: session.user_id, email: session.email },
        session.family_id,
      ),
    );
  });

  // POST /auth/logout: revokes the session's whole family (this phone's login).
  routes.post('/auth/logout', requireAuth(deps), async (c) => {
    const { sessionId } = c.var.user;
    const nowIso = new Date(clock()).toISOString();
    await c.env.DB.prepare(
      `UPDATE sessions SET revoked_at = ?
       WHERE revoked_at IS NULL AND family_id = (SELECT family_id FROM sessions WHERE id = ?)`,
    )
      .bind(nowIso, sessionId)
      .run();
    return c.json({ ok: true });
  });

  // DELETE /account: the only physical delete. Coaching data first (docs/V3-PLAN.md section 6), then one batch. The token dies with the account, so a
  // second call with the same token is 401; a repeat with a fresh token (new login) is 200 again.
  routes.delete('/account', requireAuth(deps), async (c) => {
    const { id, email } = c.var.user;
    const db = c.env.DB;
    // Links, invites and assignments first (programs given to students are released, not deleted).
    await removeCoachingData(db, id, clock());
    await db.batch([
      db.prepare('DELETE FROM sync_rows WHERE owner_id = ?').bind(id),
      db.prepare('DELETE FROM workout_digests WHERE owner_id = ?').bind(id),
      db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(id),
      db.prepare('DELETE FROM identities WHERE user_id = ?').bind(id),
      db.prepare('DELETE FROM login_codes WHERE email = ?').bind(email),
      db.prepare('DELETE FROM users WHERE id = ?').bind(id),
    ]);
    return c.json({ ok: true });
  });

  return routes;
}
