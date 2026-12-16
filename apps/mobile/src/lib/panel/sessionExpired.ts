import { useSyncExternalStore } from 'react';

/**
 * The panel's session is dead: a request came back 401 and the token refresh was refused too (the
 * session was revoked, expired, or this tab's refresh token was already used). The W5 «Tu sesión
 * venció» window is shown over the page until the coach enters a new code; the page underneath is
 * left as it was, so what was being built (drafts) is not lost.
 */
/** Web preview only: `?expired=1` draws the window to compare it with design/W5. */
const previewExpired =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location?.search ?? '').get('expired') === '1';
let expired = previewExpired;
const listeners = new Set<() => void>();

const emit = () => {
  for (const listener of [...listeners]) listener();
};

export function markSessionExpired(): void {
  if (expired) return;
  expired = true;
  emit();
}

export function clearSessionExpired(): void {
  if (!expired) return;
  expired = false;
  emit();
}

export function useSessionExpired(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => expired,
    () => false,
  );
}
