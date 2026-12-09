import type {
  AuthCodeFailure,
  AuthCodeResponse,
  AuthLocale,
  AuthSession,
  AuthVerifyError,
} from '../contracts';
import type { SyncTransport } from './engine';

/** Why a request never got an answer: no connection ("offline") or anything else ("error"). */
export class AuthRequestError extends Error {
  constructor(readonly kind: 'offline' | 'error') {
    super(`auth request failed: ${kind}`);
    this.name = 'AuthRequestError';
  }
}

export type AuthVerifyResult =
  | { ok: true; session: AuthSession }
  | { ok: false; reason: AuthCodeFailure; attemptsLeft?: number }
  | { ok: false; reason: 'offline' | 'error' };

export type AuthDeleteAccountResult =
  | { ok: true }
  /** "unauthorized": the token is dead (expired, logged out, or the account is already gone). */
  | { ok: false; reason: 'unauthorized' | 'offline' | 'error' };

export interface AuthClient {
  /** Always resolves with the neutral answer; rejects with AuthRequestError when it could not ask. */
  requestCode(email: string, locale: AuthLocale): Promise<AuthCodeResponse>;
  verify(email: string, code: string, deviceId: string): Promise<AuthVerifyResult>;
  deleteAccount(accessToken: string): Promise<AuthDeleteAccountResult>;
}

const CODE_FAILURES: readonly string[] = ['wrong', 'expired', 'tooManyAttempts'];

/** Thin client of the login endpoints (docs/V2-PLAN.md §3) over the same transport as the engine. */
export function createAuthClient(transport: SyncTransport): AuthClient {
  const base = transport.baseUrl.replace(/\/+$/, '');

  async function call(
    method: 'POST' | 'DELETE',
    path: string,
    body?: unknown,
    token?: string,
  ): Promise<{ status: number; json: unknown }> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token !== undefined) headers.Authorization = `Bearer ${token}`;
    let response;
    try {
      response = await transport.fetch(`${base}${path}`, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch {
      // fetch rejects when there is no connection (TypeError "Network request failed" in React Native).
      throw new AuthRequestError('offline');
    }
    let json: unknown = null;
    try {
      json = await response.json();
    } catch {
      // An empty or non-JSON body: the status still says what happened.
    }
    return { status: response.status, json };
  }

  return {
    async requestCode(email, locale) {
      const { status, json } = await call('POST', '/auth/code', { email, locale });
      if (status !== 200 || typeof json !== 'object' || json === null) {
        throw new AuthRequestError('error');
      }
      return json as AuthCodeResponse;
    },

    async verify(email, code, deviceId) {
      let res;
      try {
        res = await call('POST', '/auth/verify', { email, code, deviceId });
      } catch (error) {
        return { ok: false, reason: error instanceof AuthRequestError ? error.kind : 'error' };
      }
      if (res.status === 200 && typeof res.json === 'object' && res.json !== null) {
        return { ok: true, session: res.json as AuthSession };
      }
      const body = res.json as Partial<AuthVerifyError> | null;
      if (
        res.status === 400 &&
        body?.error === 'invalid_code' &&
        typeof body.reason === 'string' &&
        CODE_FAILURES.includes(body.reason)
      ) {
        return {
          ok: false,
          reason: body.reason,
          ...(body.reason === 'wrong' && typeof body.attemptsLeft === 'number'
            ? { attemptsLeft: body.attemptsLeft }
            : {}),
        };
      }
      return { ok: false, reason: 'error' };
    },

    async deleteAccount(accessToken) {
      try {
        const { status } = await call('DELETE', '/account', undefined, accessToken);
        if (status === 200) return { ok: true };
        return { ok: false, reason: status === 401 ? 'unauthorized' : 'error' };
      } catch (error) {
        return { ok: false, reason: error instanceof AuthRequestError ? error.kind : 'error' };
      }
    },
  };
}
