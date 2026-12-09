import type { AuthSession } from '../contracts';
import { AuthRequestError, createAuthClient } from './authClient';
import type { FetchLike } from './engine';

type Call = { url: string; method: string; headers: Record<string, string>; body?: string };

function fakeFetch(status: number, body: unknown, calls: Call[] = []): FetchLike {
  return async (url, init) => {
    calls.push({ url, ...init });
    return { status, json: async () => body };
  };
}

const session: AuthSession = {
  accessToken: 'a',
  refreshToken: 'r',
  accessExpiresAt: '2026-12-06T13:00:00.000Z',
  refreshExpiresAt: '2027-06-04T12:00:00.000Z',
  user: { id: 'u1', email: 'ana@example.com' },
};

const offline: FetchLike = async () => {
  throw new TypeError('Network request failed');
};

describe('requestCode', () => {
  it('posts email and locale and returns the neutral answer', async () => {
    const calls: Call[] = [];
    const client = createAuthClient({
      baseUrl: 'https://api.test/',
      fetch: fakeFetch(200, { ok: true }, calls),
    });
    await expect(client.requestCode('ana@example.com', 'es')).resolves.toEqual({ ok: true });
    expect(calls[0]).toMatchObject({ url: 'https://api.test/auth/code', method: 'POST' });
    expect(JSON.parse(calls[0]?.body ?? '{}')).toEqual({ email: 'ana@example.com', locale: 'es' });
  });

  it('passes the test-mode code through', async () => {
    const client = createAuthClient({
      baseUrl: 'https://api.test',
      fetch: fakeFetch(200, { ok: true, testMode: true, code: '123456' }),
    });
    await expect(client.requestCode('ana@example.com', 'en')).resolves.toEqual({
      ok: true,
      testMode: true,
      code: '123456',
    });
  });

  it('rejects with offline when there is no connection, error on a bad answer', async () => {
    await expect(
      createAuthClient({ baseUrl: 'https://api.test', fetch: offline }).requestCode('a@b.co', 'es'),
    ).rejects.toMatchObject({ kind: 'offline' });
    const bad = createAuthClient({ baseUrl: 'https://api.test', fetch: fakeFetch(500, null) });
    await expect(bad.requestCode('a@b.co', 'es')).rejects.toBeInstanceOf(AuthRequestError);
    await expect(bad.requestCode('a@b.co', 'es')).rejects.toMatchObject({ kind: 'error' });
  });
});

describe('verify', () => {
  const verify = (fetch: FetchLike) =>
    createAuthClient({ baseUrl: 'https://api.test', fetch }).verify(
      'ana@example.com',
      '123456',
      'dev-1',
    );

  it('returns the session on success and sends the device id', async () => {
    const calls: Call[] = [];
    const res = await createAuthClient({
      baseUrl: 'https://api.test',
      fetch: fakeFetch(200, session, calls),
    }).verify('ana@example.com', '123456', 'dev-1');
    expect(res).toEqual({ ok: true, session });
    expect(JSON.parse(calls[0]?.body ?? '{}')).toEqual({
      email: 'ana@example.com',
      code: '123456',
      deviceId: 'dev-1',
    });
  });

  it('maps a wrong code with the attempts left', async () => {
    const res = await verify(
      fakeFetch(400, { error: 'invalid_code', reason: 'wrong', attemptsLeft: 3 }),
    );
    expect(res).toEqual({ ok: false, reason: 'wrong', attemptsLeft: 3 });
  });

  it('maps expired and tooManyAttempts (no attemptsLeft)', async () => {
    expect(await verify(fakeFetch(400, { error: 'invalid_code', reason: 'expired' }))).toEqual({
      ok: false,
      reason: 'expired',
    });
    expect(
      await verify(fakeFetch(400, { error: 'invalid_code', reason: 'tooManyAttempts' })),
    ).toEqual({ ok: false, reason: 'tooManyAttempts' });
  });

  it('maps a network failure to offline', async () => {
    expect(await verify(offline)).toEqual({ ok: false, reason: 'offline' });
  });

  it('maps anything unexpected to error', async () => {
    expect(await verify(fakeFetch(500, null))).toEqual({ ok: false, reason: 'error' });
    expect(await verify(fakeFetch(400, { error: 'invalid_request' }))).toEqual({
      ok: false,
      reason: 'error',
    });
    expect(await verify(fakeFetch(400, { error: 'invalid_code', reason: 'weird' }))).toEqual({
      ok: false,
      reason: 'error',
    });
    const notJson: FetchLike = async () => ({
      status: 502,
      json: async () => {
        throw new SyntaxError('Unexpected token <');
      },
    });
    expect(await verify(notJson)).toEqual({ ok: false, reason: 'error' });
  });
});

describe('deleteAccount', () => {
  it('sends DELETE /account with the bearer token', async () => {
    const calls: Call[] = [];
    const client = createAuthClient({
      baseUrl: 'https://api.test',
      fetch: fakeFetch(200, { ok: true }, calls),
    });
    await expect(client.deleteAccount('tok')).resolves.toEqual({ ok: true });
    expect(calls[0]).toMatchObject({
      url: 'https://api.test/account',
      method: 'DELETE',
      headers: { Authorization: 'Bearer tok' },
    });
    expect(calls[0]?.body).toBeUndefined();
  });

  it('maps 401, network failures and other statuses', async () => {
    const run = (fetch: FetchLike) =>
      createAuthClient({ baseUrl: 'https://api.test', fetch }).deleteAccount('tok');
    expect(await run(fakeFetch(401, { error: 'unauthorized' }))).toEqual({
      ok: false,
      reason: 'unauthorized',
    });
    expect(await run(offline)).toEqual({ ok: false, reason: 'offline' });
    expect(await run(fakeFetch(500, null))).toEqual({ ok: false, reason: 'error' });
  });
});
