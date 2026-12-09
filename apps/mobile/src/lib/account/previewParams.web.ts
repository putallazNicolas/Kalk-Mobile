import { FREE_WORKOUTS_WITHOUT_ACCOUNT, type SyncSnapshot } from '@gym/core';

/**
 * Web preview only: `?workouts=142` makes the welcome screen show the "quien actualiza desde la
 * V1.1" variant (design/A1) with that many workouts, to compare it against its artboard without
 * a database full of workouts. Same idea as `?kb=` (lib/devKeyboard.web.ts). Not shipped in native.
 */
function read(): number | null {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('workouts');
  const n = raw === null ? NaN : Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : null;
}
export const PREVIEW_WORKOUT_COUNT: number | null = read();

/**
 * Web preview only: `?android=1` draws the Android variants of the account screens (back arrow,
 * "Pegar", paddings) and an Android status bar and gesture bar (see `PreviewInsets.web.tsx`),
 * because the browser has no Android to run.
 */
export const PREVIEW_ANDROID: boolean =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('android') === '1';

/**
 * Web preview only: fakes the sync snapshot to draw the margin of design/A7 without a database or a
 * server. `?guest=N` is the number of workouts started without an account (it turns the override
 * on), `&offline=1` no signal, `&pending=1` the 4th was started offline, `&account=1` with an account.
 */
function readSync(): Partial<SyncSnapshot> | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('guest');
  const used = raw === null ? NaN : Number(raw);
  if (!Number.isInteger(used) || used < 0) return null;
  const offline = params.get('offline') === '1';
  const hasAccount = params.get('account') === '1';
  return {
    guestWorkoutsUsed: used,
    hasAccount,
    registroRequerido: !hasAccount && !offline && used >= FREE_WORKOUTS_WITHOUT_ACCOUNT,
    status: offline ? 'sinSeñal' : 'todoSubido',
    ...(params.get('pending') === '1' ? { pendingAccountGate: true } : {}),
  };
}
export const PREVIEW_SYNC: Partial<SyncSnapshot> | null = readSync();
