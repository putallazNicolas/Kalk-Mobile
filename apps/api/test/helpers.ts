import type { AuthSession } from '@gym/core';
import { env } from 'cloudflare:workers';
import { beforeEach } from 'vitest';
import { createApp } from '../src/index';
import type { EmailSender, LoginEmail } from '../src/email';

// Every test starts from empty tables (children first because of foreign keys).
beforeEach(async () => {
  await env.DB.batch(
    [
      'program_assignments',

      'coach_links',
      'coach_invites',
      'sync_rows',
      'workout_digests',
      'sessions',
      'identities',
      'login_codes',
      'rate_limits',
      'users',
    ].map((t) => env.DB.prepare(`DELETE FROM ${t}`)),
  );
});

export const START = Date.parse('2026-12-06T12:00:00.000Z');

/** Bindings are not enumerable on `env`, so the base is built by hand; `overrides` replace vars. */
function testEnv(overrides: Record<string, unknown>): Env {
  const base = {
    DB: env.DB,
    ENVIRONMENT: env.ENVIRONMENT,
    EMAIL_MODE: env.EMAIL_MODE,
    EMAIL_FROM: env.EMAIL_FROM,
    TEST_EMAILS: env.TEST_EMAILS,
    SITE_URL: env.SITE_URL,
    APP_ORIGIN: env.APP_ORIGIN,
    AUTH_SECRET: env.AUTH_SECRET,
  };
  return { ...base, ...overrides } as unknown as Env;
}

export interface Harness {
  sent: LoginEmail[];
  clock: { now: number };
  request(
    path: string,
    init?: RequestInit & { ip?: string },
    overrides?: Record<string, unknown>,
  ): Promise<Response>;
  /** Asks for a code and returns it from the captured email. */
  requestCode(email: string, ip?: string): Promise<string>;
  login(email: string, deviceId?: string): Promise<AuthSession>;
  post(path: string, body: unknown, ip?: string): Promise<Response>;
  authed(path: string, method: string, session: AuthSession): Promise<Response>;
}

export function makeHarness(): Harness {
  const sent: LoginEmail[] = [];
  const clock = { now: START };
  const emailSender: EmailSender = {
    async sendLoginCode(email) {
      sent.push(email);
    },
  };
  const app = createApp({ emailSender, now: () => clock.now });

  const request: Harness['request'] = (path, init = {}, overrides = {}) => {
    const { ip, ...rest } = init;
    const headers = new Headers(rest.headers);
    if (ip) headers.set('CF-Connecting-IP', ip);
    return Promise.resolve(
      app.request(`http://api.test${path}`, { ...rest, headers }, testEnv(overrides)),
    );
  };
  const post: Harness['post'] = (path, body, ip) =>
    request(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      ip,
    });
  const requestCode: Harness['requestCode'] = async (email, ip = '1.1.1.1') => {
    const before = sent.length;
    const res = await post('/auth/code', { email, locale: 'es' }, ip);
    if (res.status !== 200 || sent.length !== before + 1)
      throw new Error(`no email was sent: ${res.status} ${await res.text()}`);
    return sent[sent.length - 1]!.code;
  };
  const login: Harness['login'] = async (email, deviceId = 'dev-1') => {
    const code = await requestCode(email);
    const res = await post('/auth/verify', { email, code, deviceId });
    if (res.status !== 200) throw new Error(`verify failed: ${res.status}`);
    return (await res.json()) as AuthSession;
  };
  const authed: Harness['authed'] = (path, method, session) =>
    request(path, { method, headers: { Authorization: `Bearer ${session.accessToken}` } });

  return { sent, clock, request, requestCode, login, post, authed };
}
