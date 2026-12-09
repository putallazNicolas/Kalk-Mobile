import type { AuthClient, TokenStore } from '@gym/core';

import type { SyncEngineLike } from '../sync/SyncProvider';

/** The slice of the engine the sign out and delete flows use (a fake with these is enough in tests). */
export type FlowEngine = Pick<SyncEngineLike, 'getSnapshot' | 'logout' | 'syncNow'>;

export type SignOutResult =
  /** The phone was wiped. */
  | 'signedOut'
  /** Nothing done: the person cancelled, or chose "Esperar" with changes pending. */
  | 'cancelled'
  /** There is no account on this phone: nothing to sign out of. */
  | 'noAccount';

export interface SignOutAsks {
  /** "¿Cerrar sesión?" (nothing pending). */
  plain: () => Promise<boolean>;
  /** "Quedan N cambios sin subir": true = "Cerrar sesión igual", false = "Esperar". */
  pending: (count: number) => Promise<boolean>;
}

/**
 * SignOut (design/S11): asks first; with changes pending the engine refuses (`logout()` without
 * `force` only reports the count), the person is warned, and only "Cerrar sesión igual" calls
 * `logout({ force: true })`. The engine wipes the phone and clears the tokens.
 */
export async function signOut(engine: FlowEngine, ask: SignOutAsks): Promise<SignOutResult> {
  if (engine.getSnapshot().pending === 0 && !(await ask.plain())) return 'cancelled';
  const first = await engine.logout();
  if (first.loggedOut) return 'signedOut';
  if (first.pending === 0) return 'noAccount';
  if (!(await ask.pending(first.pending))) return 'cancelled';
  const forced = await engine.logout({ force: true });
  return forced.loggedOut ? 'signedOut' : 'noAccount';
}

export type DeleteResult =
  /** The account is gone on the server and the phone was wiped. */
  | 'deleted'
  | 'offline'
  /** The session is dead and could not be renewed: the account may still exist. */
  | 'unauthorized'
  | 'error';

/**
 * DeleteAccount (design/S11): `DELETE /account` with the stored token; on 401 the engine renews the
 * session (`syncNow` refreshes the tokens it holds) and it is asked once more. Only a 200 wipes the
 * phone, the same wipe as signing out; offline, unauthorized and errors leave everything as it was.
 */
export async function deleteAccount(
  engine: FlowEngine,
  auth: Pick<AuthClient, 'deleteAccount'>,
  tokens: Pick<TokenStore, 'load'>,
): Promise<DeleteResult> {
  let attempt = 0;
  for (;;) {
    const session = await tokens.load();
    if (!session) return 'unauthorized';
    const result = await auth.deleteAccount(session.accessToken);
    if (result.ok) {
      await engine.logout({ force: true });
      return 'deleted';
    }
    if (result.reason !== 'unauthorized') return result.reason;
    if (attempt++ > 0) return 'unauthorized';
    await engine.syncNow().catch(() => undefined);
  }
}

/** Whether what was typed confirms the deletion: BORRAR, ignoring case and surrounding spaces. */
export function confirmsDeletion(typed: string): boolean {
  return typed.trim().toUpperCase() === 'BORRAR';
}
