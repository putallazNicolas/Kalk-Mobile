import type { AuthSession, TokenStore } from '@gym/core';

import { kv } from './kv';

const SESSION_KEY = 'kalk.session';

/** The session (access and refresh tokens, user) in expo-secure-store; the interface the sync engine takes. */
export function createTokenStore(): TokenStore {
  return {
    async load() {
      const raw = await kv.get(SESSION_KEY);
      if (raw === null) return null;
      try {
        const session = JSON.parse(raw) as Partial<AuthSession> | null;
        return session && typeof session.accessToken === 'string' && session.user
          ? (session as AuthSession)
          : null;
      } catch {
        // A damaged value is the same as no session: log in again.
        return null;
      }
    },
    async save(session) {
      await kv.set(SESSION_KEY, JSON.stringify(session));
    },
    async clear() {
      await kv.remove(SESSION_KEY);
    },
  };
}

export const tokenStore: TokenStore = createTokenStore();
