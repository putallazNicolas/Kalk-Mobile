import { FREE_WORKOUTS_WITHOUT_ACCOUNT, type SyncSnapshot } from '@gym/core';

import { ACCOUNTS_AVAILABLE } from '../account/config';

/**
 * The margin of workouts without an account (design/A7, docs/SCREENS.md §4.10). Pure functions of
 * the sync snapshot: what Hoy and the Resumen say, and what starting a workout does. A workout is
 * never blocked for lack of signal, nor for lack of a server. `available` is false when this build
 * has no API (`ACCOUNTS_AVAILABLE`): then there is no margin at all.
 */

export type MarginSnapshot = Pick<
  SyncSnapshot,
  'hasAccount' | 'guestWorkoutsUsed' | 'registroRequerido' | 'pendingAccountGate'
>;

/** Workouts that can still be started without an account, 0 to 3. */
export function guestRemaining(snapshot: Pick<SyncSnapshot, 'guestWorkoutsUsed'>): number {
  return Math.max(0, FREE_WORKOUTS_WITHOUT_ACCOUNT - snapshot.guestWorkoutsUsed);
}

/** The calm line in Hoy and the box in the Resumen: nothing with an account, else how many are left. */
export type MarginNotice = { kind: 'left'; remaining: number } | { kind: 'spent' };

export function marginNotice(
  snapshot: MarginSnapshot,
  available: boolean = ACCOUNTS_AVAILABLE,
): MarginNotice | null {
  if (!available || snapshot.hasAccount) return null;
  const remaining = guestRemaining(snapshot);
  return remaining > 0 ? { kind: 'left', remaining } : { kind: 'spent' };
}

/**
 * What starting a workout does:
 * - `start`: normal.
 * - `gate`: no account, the allowance is used and the server answers: ask for the account first (A7
 *   phone 3). `registroRequerido` is only true online with a server that answered.
 * - `startOffline`: same, but with no signal or no server: start anyway, ask later (A7 phone 4).
 */
export type StartDecision = 'start' | 'gate' | 'startOffline';

export function decideStart(
  snapshot: MarginSnapshot,
  available: boolean = ACCOUNTS_AVAILABLE,
): StartDecision {
  if (!available || snapshot.hasAccount || guestRemaining(snapshot) > 0) return 'start';
  return snapshot.registroRequerido ? 'gate' : 'startOffline';
}

/** "Volvió la señal" (A7 phone 5): a workout was started offline over the allowance and now there is signal. */
export function shouldShowSignalGate(
  snapshot: MarginSnapshot,
  available: boolean = ACCOUNTS_AVAILABLE,
): boolean {
  return (
    available &&
    snapshot.pendingAccountGate === true &&
    !snapshot.hasAccount &&
    snapshot.registroRequerido
  );
}
