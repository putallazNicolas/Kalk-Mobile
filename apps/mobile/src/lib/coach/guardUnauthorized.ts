import type { CoachClient } from '@gym/core';

/**
 * Wraps a coach client so that a call that fails with «unauthorized» (a 401 whose token refresh was
 * refused as well) tells `onUnauthorized`. It does not change what the call returns: the screens keep
 * their own handling; the panel uses this to show «Tu sesión venció».
 */
export function guardUnauthorized(client: CoachClient, onUnauthorized: () => void): CoachClient {
  const guarded: Record<string, unknown> = {};
  for (const [name, member] of Object.entries(client)) {
    if (typeof member !== 'function') {
      guarded[name] = member;
      continue;
    }
    guarded[name] = (...args: unknown[]) => {
      const result = (member as (...a: unknown[]) => unknown).apply(client, args);
      if (result instanceof Promise) {
        void result.then(
          (value: unknown) => {
            if (
              typeof value === 'object' &&
              value !== null &&
              (value as { ok?: unknown }).ok === false &&
              (value as { reason?: unknown }).reason === 'unauthorized'
            )
              onUnauthorized();
          },
          () => undefined,
        );
      }
      return result;
    };
  }
  return guarded as unknown as CoachClient;
}
