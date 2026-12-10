import {
  ACCESS_TOKEN_TTL_MS,
  LOGIN_CODE_MAX_ATTEMPTS,
  LOGIN_CODE_TTL_MS,
  RATE_LIMIT_PER_EMAIL,
  RATE_LIMIT_PER_IP,
  RATE_LIMIT_WINDOW_MS,
  REFRESH_TOKEN_TTL_MS,
  type AuthSession,
} from '@gym/core';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { cloudflareEmailSender, renderLoginEmail } from '../src/email';
import { makeHarness } from './helpers';

const EMAIL = 'ana@example.com';
const wrong = (code: string) => (code === '000000' ? '000001' : '000000');

async function count(table: string, where = '1 = 1', ...binds: unknown[]): Promise<number> {
  const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`)
    .bind(...binds)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

describe('POST /auth/code', () => {
  it('answers a neutral 200 and sends a 6-digit code, normalizing the email', async () => {
    const h = makeHarness();
    const res = await h.post('/auth/code', { email: '  ANA@Example.COM ', locale: 'en' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]).toMatchObject({ to: EMAIL, locale: 'en' });
    expect(h.sent[0]?.code).toMatch(/^\d{6}$/);
  });

  it('gives the same answer for an existing and a new email', async () => {
    const h = makeHarness();
    await h.login('old@example.com');
    const known = await h.post('/auth/code', { email: 'old@example.com', locale: 'es' });
    const unknown = await h.post('/auth/code', { email: 'new@example.com', locale: 'es' });
    expect(known.status).toBe(unknown.status);
    expect(await known.json()).toEqual(await unknown.json());
  });

  it('rejects a malformed request', async () => {
    const h = makeHarness();
    const res = await h.post('/auth/code', { email: 'not-an-email', locale: 'es' });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_request' });
  });

  it('stores only a hash and keeps one live code per email', async () => {
    const h = makeHarness();
    const first = await h.requestCode(EMAIL);
    const second = await h.requestCode(EMAIL);
    expect(await count('login_codes', 'email = ?', EMAIL)).toBe(1);
    const row = await env.DB.prepare('SELECT code_hash FROM login_codes').first<{
      code_hash: string;
    }>();
    expect(row?.code_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row?.code_hash).not.toContain(second);
    if (first !== second) {
      const res = await h.post('/auth/verify', { email: EMAIL, code: first, deviceId: 'd' });
      expect(res.status).toBe(400);
    }
  });

  it('limits per email but answers the same neutral 200 without sending', async () => {
    const h = makeHarness();
    for (let i = 0; i < RATE_LIMIT_PER_EMAIL; i++)
      await h.requestCode('limit@example.com', `10.0.0.${i}`);
    const res = await h.post(
      '/auth/code',
      { email: 'limit@example.com', locale: 'es' },
      '10.0.1.1',
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(h.sent).toHaveLength(RATE_LIMIT_PER_EMAIL);
  });

  it('limits per IP across different emails, then recovers after the window', async () => {
    const h = makeHarness();
    for (let i = 0; i < RATE_LIMIT_PER_IP; i++) await h.requestCode(`u${i}@example.com`, '9.9.9.9');
    const res = await h.post('/auth/code', { email: 'extra@example.com', locale: 'es' }, '9.9.9.9');
    expect(await res.json()).toEqual({ ok: true });
    expect(h.sent).toHaveLength(RATE_LIMIT_PER_IP);
    // Another IP is not affected.
    await h.requestCode('other@example.com', '8.8.8.8');
    h.clock.now += RATE_LIMIT_WINDOW_MS + 1;
    await h.requestCode('extra@example.com', '9.9.9.9');
  });

  it('writes the email in Spanish or English by locale, with the code', () => {
    const es = renderLoginEmail({ locale: 'es', code: '123456' });
    const en = renderLoginEmail({ locale: 'en', code: '123456' });
    expect(es.text).toContain('1 2 3 4 5 6');
    expect(es.text).toContain('Vence en 10 minutos');
    expect(en.text).toContain('expires in 10 minutes');
    expect(en.subject).toContain('123456');
    expect(es.subject).toContain('123456');
  });

  it('renders a self-contained HTML part in both locales', () => {
    for (const locale of ['es', 'en'] as const) {
      const { html, text } = renderLoginEmail({ locale, code: '123456' });
      expect(html).toContain('123456');
      expect(text).toContain('1 2 3 4 5 6');
      expect(html).toContain(`lang="${locale}"`);
      expect(html).toContain('<meta charset="utf-8">');
      for (const forbidden of ['<img', 'src=', 'url(', 'http', '<link', '<a ', 'href']) {
        expect(html).not.toContain(forbidden);
      }
    }
    expect(renderLoginEmail({ locale: 'es', code: '123456' }).html).toContain(
      'Vence en 10 minutos. Si no lo pediste vos, ignorá este email.',
    );
  });

  it('refuses a code that is not 6 digits', () => {
    expect(() => renderLoginEmail({ locale: 'es', code: '<b>1</b>' })).toThrow();
  });

  it('the Cloudflare sender passes both text and html', async () => {
    const sent: Record<string, unknown>[] = [];
    const binding = { send: async (m: Record<string, unknown>) => void sent.push(m) };
    await cloudflareEmailSender(binding as unknown as SendEmail, 'Kalk <a@b.c>').sendLoginCode({
      to: EMAIL,
      locale: 'es',
      code: '123456',
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ from: 'Kalk <a@b.c>', to: EMAIL });
    expect(String(sent[0]?.text)).toContain('1 2 3 4 5 6');
    expect(String(sent[0]?.html)).toContain('<!doctype html>');
  });
});

describe('POST /auth/verify', () => {
  it('creates the user and an email identity on first login and returns a session', async () => {
    const h = makeHarness();
    const session = await h.login(EMAIL);
    expect(session.user.email).toBe(EMAIL);
    expect(session.accessExpiresAt).toBe(new Date(h.clock.now + ACCESS_TOKEN_TTL_MS).toISOString());
    expect(session.refreshExpiresAt).toBe(
      new Date(h.clock.now + REFRESH_TOKEN_TTL_MS).toISOString(),
    );
    expect(await count('users', 'email = ?', EMAIL)).toBe(1);
    expect(await count('identities', "user_id = ? AND provider = 'email'", session.user.id)).toBe(
      1,
    );
  });

  it('stores both tokens hashed', async () => {
    const h = makeHarness();
    const s = await h.login(EMAIL);
    const row = await env.DB.prepare('SELECT access_hash, refresh_hash FROM sessions').first<{
      access_hash: string;
      refresh_hash: string;
    }>();
    expect(row?.access_hash).not.toBe(s.accessToken);
    expect(row?.refresh_hash).not.toBe(s.refreshToken);
    expect(row?.access_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('reuses the same user on the next login', async () => {
    const h = makeHarness();
    const a = await h.login(EMAIL);
    const b = await h.login(EMAIL, 'dev-2');
    expect(b.user.id).toBe(a.user.id);
    expect(await count('users')).toBe(1);
    expect(await count('identities')).toBe(1);
  });

  it('answers invalid_code for a wrong code, and the right one still works after', async () => {
    const h = makeHarness();
    const code = await h.requestCode(EMAIL);
    const bad = await h.post('/auth/verify', { email: EMAIL, code: wrong(code), deviceId: 'd' });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({
      error: 'invalid_code',
      reason: 'wrong',
      attemptsLeft: LOGIN_CODE_MAX_ATTEMPTS - 1,
    });
    const ok = await h.post('/auth/verify', { email: EMAIL, code, deviceId: 'd' });
    expect(ok.status).toBe(200);
  });

  it('deletes the code on the 5th wrong attempt, even if the 6th is correct', async () => {
    const h = makeHarness();
    const code = await h.requestCode(EMAIL);
    const bodies: unknown[] = [];
    for (let i = 0; i < LOGIN_CODE_MAX_ATTEMPTS; i++) {
      const res = await h.post('/auth/verify', { email: EMAIL, code: wrong(code), deviceId: 'd' });
      expect(res.status).toBe(400);
      bodies.push(await res.json());
    }
    // 4 left, 3, 2, 1, then the failure that deletes the code.
    expect(bodies).toEqual([
      ...[4, 3, 2, 1].map((attemptsLeft) => ({
        error: 'invalid_code',
        reason: 'wrong',
        attemptsLeft,
      })),
      { error: 'invalid_code', reason: 'tooManyAttempts' },
    ]);
    expect(await count('login_codes')).toBe(0);
    // Later tries, even with the right code, find no code: expired.
    const res = await h.post('/auth/verify', { email: EMAIL, code, deviceId: 'd' });
    expect(await res.json()).toEqual({ error: 'invalid_code', reason: 'expired' });
  });

  it('still accepts the code after fewer than 5 wrong attempts', async () => {
    const h = makeHarness();
    const code = await h.requestCode(EMAIL);
    for (let i = 0; i < LOGIN_CODE_MAX_ATTEMPTS - 1; i++) {
      await h.post('/auth/verify', { email: EMAIL, code: wrong(code), deviceId: 'd' });
    }
    const res = await h.post('/auth/verify', { email: EMAIL, code, deviceId: 'd' });
    expect(res.status).toBe(200);
  });

  it('rejects an expired code with reason expired', async () => {
    const h = makeHarness();
    const code = await h.requestCode(EMAIL);
    h.clock.now += LOGIN_CODE_TTL_MS;
    const res = await h.post('/auth/verify', { email: EMAIL, code, deviceId: 'd' });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_code', reason: 'expired' });
    expect(await count('login_codes')).toBe(0);
  });

  it('accepts the code right before it expires', async () => {
    const h = makeHarness();
    const code = await h.requestCode(EMAIL);
    h.clock.now += LOGIN_CODE_TTL_MS - 1;
    const res = await h.post('/auth/verify', { email: EMAIL, code, deviceId: 'd' });
    expect(res.status).toBe(200);
  });

  it('does not allow reusing a code', async () => {
    const h = makeHarness();
    const code = await h.requestCode(EMAIL);
    const first = await h.post('/auth/verify', { email: EMAIL, code, deviceId: 'd' });
    expect(first.status).toBe(200);
    const again = await h.post('/auth/verify', { email: EMAIL, code, deviceId: 'd' });
    expect(again.status).toBe(400);
    expect(await again.json()).toEqual({ error: 'invalid_code', reason: 'expired' });
  });

  it('answers expired when there is no code at all', async () => {
    const h = makeHarness();
    const res = await h.post('/auth/verify', {
      email: 'nobody@example.com',
      code: '123456',
      deviceId: 'd',
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_code', reason: 'expired' });
    expect(await count('users', 'email = ?', 'nobody@example.com')).toBe(0);
  });

  it('rejects a missing deviceId as invalid_request', async () => {
    const h = makeHarness();
    const code = await h.requestCode(EMAIL);
    const res = await h.post('/auth/verify', { email: EMAIL, code });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_request' });
  });
});

describe('POST /auth/refresh', () => {
  const refresh = (h: ReturnType<typeof makeHarness>, refreshToken: string) =>
    h.post('/auth/refresh', { refreshToken });

  it('rotates the refresh token and the new access token works', async () => {
    const h = makeHarness();
    const first = await h.login(EMAIL);
    h.clock.now += 30 * 60 * 1000;
    const res = await refresh(h, first.refreshToken);
    expect(res.status).toBe(200);
    const second = (await res.json()) as AuthSession;
    expect(second.refreshToken).not.toBe(first.refreshToken);
    expect(second.accessToken).not.toBe(first.accessToken);
    expect(second.user).toEqual(first.user);
    expect((await h.authed('/auth/logout', 'POST', first)).status).toBe(401);
    expect((await h.authed('/auth/logout', 'POST', second)).status).toBe(200);
  });

  it('revokes the whole family when an old refresh token is used again', async () => {
    const h = makeHarness();
    const first = await h.login(EMAIL);
    const second = (await (await refresh(h, first.refreshToken)).json()) as AuthSession;
    const third = (await (await refresh(h, second.refreshToken)).json()) as AuthSession;
    // The thief (or the phone) replays the first one.
    const replay = await refresh(h, first.refreshToken);
    expect(replay.status).toBe(401);
    expect(await replay.json()).toEqual({ error: 'invalid_refresh' });
    // Everything in the family is dead: the newest refresh and access tokens too.
    expect((await refresh(h, third.refreshToken)).status).toBe(401);
    expect((await h.authed('/auth/logout', 'POST', third)).status).toBe(401);
  });

  it('does not touch another login of the same user', async () => {
    const h = makeHarness();
    const phone = await h.login(EMAIL, 'phone');
    const tablet = await h.login(EMAIL, 'tablet');
    await refresh(h, phone.refreshToken);
    await refresh(h, phone.refreshToken); // replay: kills only the phone family
    expect((await h.authed('/auth/logout', 'POST', tablet)).status).toBe(200);
  });

  it('rejects unknown and expired refresh tokens', async () => {
    const h = makeHarness();
    expect((await refresh(h, 'nope')).status).toBe(401);
    const s = await h.login(EMAIL);
    h.clock.now += REFRESH_TOKEN_TTL_MS;
    const res = await refresh(h, s.refreshToken);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'invalid_refresh' });
  });

  it('rejects a bad body as invalid_request', async () => {
    const h = makeHarness();
    const res = await h.post('/auth/refresh', {});
    expect(res.status).toBe(400);
  });
});

describe('auth middleware, logout and account deletion', () => {
  it('rejects a missing, malformed, wrong or expired access token', async () => {
    const h = makeHarness();
    const s = await h.login(EMAIL);
    expect((await h.request('/auth/logout', { method: 'POST' })).status).toBe(401);
    const malformed = await h.request('/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Token ${s.accessToken}` },
    });
    expect(malformed.status).toBe(401);
    expect((await h.authed('/auth/logout', 'POST', { ...s, accessToken: 'x' })).status).toBe(401);
    h.clock.now += ACCESS_TOKEN_TTL_MS;
    const expired = await h.authed('/auth/logout', 'POST', s);
    expect(expired.status).toBe(401);
    expect(await expired.json()).toEqual({ error: 'unauthorized' });
  });

  it('logout revokes the session: the access token and the refresh token stop working', async () => {
    const h = makeHarness();
    const s = await h.login(EMAIL);
    expect((await h.authed('/auth/logout', 'POST', s)).status).toBe(200);
    expect((await h.authed('/auth/logout', 'POST', s)).status).toBe(401);
    expect((await h.post('/auth/refresh', { refreshToken: s.refreshToken })).status).toBe(401);
  });

  it('deletes every row of the user and nothing of anybody else', async () => {
    const h = makeHarness();
    const a = await h.login(EMAIL);
    const b = await h.login('bea@example.com');
    const insert = (owner: string, id: string) =>
      env.DB.prepare(
        `INSERT INTO sync_rows (entity, id, owner_id, payload, updated_at, device_id, server_seq)
         VALUES ('workout', ?, ?, '{}', 'x', 'd', 1)`,
      )
        .bind(id, owner)
        .run();
    await insert(a.user.id, 'w1');
    await insert(b.user.id, 'w2');
    await h.requestCode(EMAIL); // a live code for the deleted user

    const res = await h.authed('/account', 'DELETE', a);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });

    expect(await count('users', 'id = ?', a.user.id)).toBe(0);
    expect(await count('identities', 'user_id = ?', a.user.id)).toBe(0);
    expect(await count('sessions', 'user_id = ?', a.user.id)).toBe(0);
    expect(await count('sync_rows', 'owner_id = ?', a.user.id)).toBe(0);
    expect(await count('login_codes', 'email = ?', EMAIL)).toBe(0);
    expect(await count('users', 'id = ?', b.user.id)).toBe(1);
    expect(await count('sync_rows', 'owner_id = ?', b.user.id)).toBe(1);
  });

  it('is idempotent: the dead token gets 401, a fresh login deletes again with 200', async () => {
    const h = makeHarness();
    const first = await h.login(EMAIL);
    expect((await h.authed('/account', 'DELETE', first)).status).toBe(200);
    expect((await h.authed('/account', 'DELETE', first)).status).toBe(401);
    const fresh = await h.login(EMAIL, 'dev-2');
    expect(fresh.user.id).not.toBe(first.user.id);
    expect((await h.authed('/account', 'DELETE', fresh)).status).toBe(200);
    expect(await count('users')).toBe(0);
  });
});

describe('reveal mode and the production guard', () => {
  const reveal = {
    EMAIL_MODE: 'reveal',
    ENVIRONMENT: 'test',
    TEST_EMAILS: 'Owner@Example.com, other@example.com',
  };

  it('reveals the code only for TEST_EMAILS, with a test-mode marker', async () => {
    const h = makeHarness();
    const res = await h.request(
      '/auth/code',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'owner@example.com', locale: 'es' }),
      },
      reveal,
    );
    const body = (await res.json()) as { ok: boolean; testMode?: boolean; code?: string };
    expect(body).toMatchObject({ ok: true, testMode: true });
    expect(body.code).toMatch(/^\d{6}$/);
    expect(res.headers.get('X-Kalk-Test-Mode')).toBe('1');
    expect(h.sent).toHaveLength(0);
    // The revealed code logs in.
    const verify = await h.post('/auth/verify', {
      email: 'owner@example.com',
      code: body.code,
      deviceId: 'd',
    });
    expect(verify.status).toBe(200);
  });

  it('never reveals for an email outside TEST_EMAILS (neutral answer, nothing leaked)', async () => {
    const h = makeHarness();
    const res = await h.request(
      '/auth/code',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'stranger@example.com', locale: 'es' }),
      },
      reveal,
    );
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.get('X-Kalk-Test-Mode')).toBeNull();
  });

  it('never reveals when TEST_EMAILS is empty', async () => {
    const h = makeHarness();
    const res = await h.request(
      '/auth/code',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'owner@example.com', locale: 'es' }),
      },
      { ...reveal, TEST_EMAILS: '' },
    );
    expect(await res.json()).toEqual({ ok: true });
  });

  it('never reveals outside "reveal" mode, even for a TEST_EMAILS address', async () => {
    const h = makeHarness();
    for (const mode of ['log', 'send'] as const) {
      const res = await h.request(
        '/auth/code',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: `owner${mode}@example.com`, locale: 'es' }),
        },
        { EMAIL_MODE: mode, TEST_EMAILS: `owner${mode}@example.com` },
      );
      expect(await res.json()).toEqual({ ok: true });
    }
  });

  it('refuses every request in production with "reveal", whatever TEST_EMAILS says', async () => {
    const h = makeHarness();
    const prod = { ...reveal, ENVIRONMENT: 'production' };
    for (const path of ['/health', '/auth/code', '/auth/verify', '/auth/refresh']) {
      const res = await h.request(
        path,
        {
          method: path === '/health' ? 'GET' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: path === '/health' ? undefined : JSON.stringify({ email: 'owner@example.com' }),
        },
        prod,
      );
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: 'config_error' });
    }
    expect(await count('login_codes')).toBe(0);
    expect(h.sent).toHaveLength(0);
  });

  it('allows "reveal" only in test and development (a misspelled environment is refused too)', async () => {
    const h = makeHarness();
    for (const ENVIRONMENT of ['prod', 'Production', 'staging', '']) {
      const res = await h.request('/health', { method: 'GET' }, { ...reveal, ENVIRONMENT });
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: 'config_error' });
    }
    for (const ENVIRONMENT of ['test', 'development']) {
      const res = await h.request('/health', { method: 'GET' }, { ...reveal, ENVIRONMENT });
      expect(res.status).toBe(200);
    }
  });

  it('allows production with "send" and refuses an unknown mode or a missing secret', async () => {
    const h = makeHarness();
    expect(
      (await h.request('/health', {}, { ENVIRONMENT: 'production', EMAIL_MODE: 'send' })).status,
    ).toBe(200);
    expect((await h.request('/health', {}, { EMAIL_MODE: 'bogus' })).status).toBe(500);
    expect((await h.request('/health', {}, { AUTH_SECRET: '' })).status).toBe(500);
  });
});
