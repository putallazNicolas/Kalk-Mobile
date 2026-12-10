import { describe, expect, it } from '@jest/globals';

import {
  decideStart,
  guestRemaining,
  marginNotice,
  shouldShowSignalGate,
  type MarginSnapshot,
} from './margin';

function snap(overrides: Partial<MarginSnapshot> & { online?: boolean } = {}): MarginSnapshot {
  const { online = true, ...rest } = overrides;
  const used = rest.guestWorkoutsUsed ?? 0;
  const hasAccount = rest.hasAccount ?? false;
  return {
    hasAccount,
    guestWorkoutsUsed: used,
    // Same rule as the engine: no account, 3 or more started, signal and a server that answered.
    registroRequerido: rest.registroRequerido ?? (!hasAccount && used >= 3 && online),
    ...(rest.pendingAccountGate === undefined
      ? {}
      : { pendingAccountGate: rest.pendingAccountGate }),
  };
}

describe('guestRemaining', () => {
  it.each([
    [0, 3],
    [1, 2],
    [2, 1],
    [3, 0],
    [4, 0],
  ])('after %i workouts %i are left', (used, left) => {
    expect(guestRemaining({ guestWorkoutsUsed: used })).toBe(left);
  });
});

describe('marginNotice (Hoy line, Resumen box)', () => {
  it.each([
    [0, 3],
    [1, 2],
    [2, 1],
  ])('with %i workouts says %i are left', (used, remaining) => {
    expect(marginNotice(snap({ guestWorkoutsUsed: used }))).toEqual({ kind: 'left', remaining });
  });

  it.each([3, 4])('with %i workouts says the allowance is spent', (used) => {
    expect(marginNotice(snap({ guestWorkoutsUsed: used }))).toEqual({ kind: 'spent' });
    expect(marginNotice(snap({ guestWorkoutsUsed: used, online: false }))).toEqual({
      kind: 'spent',
    });
  });

  it('shows nothing with an account', () => {
    for (const used of [0, 2, 4]) {
      expect(marginNotice(snap({ guestWorkoutsUsed: used, hasAccount: true }))).toBeNull();
    }
  });
});

describe('decideStart', () => {
  it.each([0, 1, 2])('starts normally with %i workouts, online or not', (used) => {
    expect(decideStart(snap({ guestWorkoutsUsed: used }))).toBe('start');
    expect(decideStart(snap({ guestWorkoutsUsed: used, online: false }))).toBe('start');
  });

  it.each([3, 4])('with %i workouts and signal asks for the account', (used) => {
    expect(decideStart(snap({ guestWorkoutsUsed: used }))).toBe('gate');
  });

  it.each([3, 4])('with %i workouts and no signal starts anyway', (used) => {
    expect(decideStart(snap({ guestWorkoutsUsed: used, online: false }))).toBe('startOffline');
  });

  it('never gates or flags an account', () => {
    for (const online of [true, false]) {
      expect(decideStart(snap({ guestWorkoutsUsed: 5, hasAccount: true, online }))).toBe('start');
    }
  });

  it('never blocks: no input gives a decision other than start / gate / startOffline', () => {
    for (const used of [0, 1, 2, 3, 4, 10]) {
      for (const online of [true, false]) {
        for (const hasAccount of [true, false]) {
          const decision = decideStart(snap({ guestWorkoutsUsed: used, online, hasAccount }));
          expect(['start', 'gate', 'startOffline']).toContain(decision);
          // Without signal the gate never shows.
          if (!online) expect(decision).not.toBe('gate');
        }
      }
    }
  });
});

describe('shouldShowSignalGate ("Volvió la señal")', () => {
  it('shows when the 4th was started offline and there is signal again', () => {
    expect(shouldShowSignalGate(snap({ guestWorkoutsUsed: 4, pendingAccountGate: true }))).toBe(
      true,
    );
  });

  it('waits while there is no signal', () => {
    expect(
      shouldShowSignalGate(snap({ guestWorkoutsUsed: 4, pendingAccountGate: true, online: false })),
    ).toBe(false);
  });

  it('does not show without the flag (already answered) or with an account', () => {
    expect(shouldShowSignalGate(snap({ guestWorkoutsUsed: 4 }))).toBe(false);
    expect(shouldShowSignalGate(snap({ guestWorkoutsUsed: 4, pendingAccountGate: false }))).toBe(
      false,
    );
    expect(
      shouldShowSignalGate(
        snap({ guestWorkoutsUsed: 4, pendingAccountGate: true, hasAccount: true }),
      ),
    ).toBe(false);
  });
});

describe('without an API configured (no accounts yet)', () => {
  it.each([0, 2, 3, 7])('never asks, never shows the margin after %i workouts', (used) => {
    for (const online of [true, false]) {
      const s = snap({ guestWorkoutsUsed: used, online, pendingAccountGate: true });
      expect(decideStart(s, false)).toBe('start');
      expect(marginNotice(s, false)).toBeNull();
      expect(shouldShowSignalGate(s, false)).toBe(false);
    }
  });
});
