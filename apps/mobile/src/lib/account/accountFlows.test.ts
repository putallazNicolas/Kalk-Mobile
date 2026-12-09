import { describe, expect, it, jest } from '@jest/globals';
import type { AuthSession } from '@gym/core';

import { deleteAccount, signOut, type FlowEngine } from './accountFlows';

function fakeEngine(pending: number, hasAccount = true) {
  let left = pending;
  const logout = jest.fn(async (options: { force?: boolean } = {}) => {
    if (!hasAccount || (left > 0 && !options.force)) return { loggedOut: false, pending: left };
    left = 0;
    return { loggedOut: true, pending };
  });
  const syncNow = jest.fn(async () => undefined);
  const engine = {
    getSnapshot: () => ({ pending: left }),
    logout,
    syncNow,
  } as unknown as FlowEngine;
  return { engine, logout, syncNow };
}

const asks = (plain: boolean, pending: boolean) => ({
  plain: jest.fn(async () => plain),
  pending: jest.fn(async (_count: number) => pending),
});

describe('signOut', () => {
  it('with nothing pending asks "¿Cerrar sesión?" and logs out without force', async () => {
    const { engine, logout } = fakeEngine(0);
    const ask = asks(true, false);
    expect(await signOut(engine, ask)).toBe('signedOut');
    expect(ask.plain).toHaveBeenCalled();
    expect(ask.pending).not.toHaveBeenCalled();
    expect(logout).toHaveBeenCalledTimes(1);
    expect(logout).toHaveBeenCalledWith();
  });

  it('does nothing when the plain question is cancelled', async () => {
    const { engine, logout } = fakeEngine(0);
    expect(await signOut(engine, asks(false, true))).toBe('cancelled');
    expect(logout).not.toHaveBeenCalled();
  });

  it('with changes pending warns with the count and "Cerrar sesión igual" forces', async () => {
    const { engine, logout } = fakeEngine(3);
    const ask = asks(true, true);
    expect(await signOut(engine, ask)).toBe('signedOut');
    expect(ask.plain).not.toHaveBeenCalled();
    expect(ask.pending).toHaveBeenCalledWith(3);
    expect(logout).toHaveBeenNthCalledWith(1);
    expect(logout).toHaveBeenNthCalledWith(2, { force: true });
  });

  it('"Esperar" leaves the phone alone', async () => {
    const { engine, logout } = fakeEngine(999);
    const ask = asks(true, false);
    expect(await signOut(engine, ask)).toBe('cancelled');
    expect(ask.pending).toHaveBeenCalledWith(999);
    expect(logout).toHaveBeenCalledTimes(1);
    expect(logout).not.toHaveBeenCalledWith({ force: true });
  });

  it('a phone without an account is never wiped', async () => {
    const { engine } = fakeEngine(0, false);
    expect(await signOut(engine, asks(true, true))).toBe('noAccount');
  });
});

const SESSION = {
  accessToken: 'token-1',
  refreshToken: 'r',
  accessExpiresAt: '2026-12-09T00:00:00.000Z',
  refreshExpiresAt: '2027-06-09T00:00:00.000Z',
  user: { id: 'u1', email: 'nico@example.com' },
} as AuthSession;

function auth(
  ...results: ({ ok: true } | { ok: false; reason: 'unauthorized' | 'offline' | 'error' })[]
) {
  const queue = [...results];
  return {
    deleteAccount: jest.fn(
      async (_token: string) => queue.shift() ?? { ok: false as const, reason: 'error' as const },
    ),
  };
}

describe('deleteAccount', () => {
  it('deletes on the server and then wipes the phone with force', async () => {
    const { engine, logout } = fakeEngine(5);
    const client = auth({ ok: true });
    const tokens = { load: jest.fn(async () => SESSION) };
    expect(await deleteAccount(engine, client, tokens)).toBe('deleted');
    expect(client.deleteAccount).toHaveBeenCalledWith('token-1');
    expect(logout).toHaveBeenCalledWith({ force: true });
  });

  it('offline: nothing is wiped', async () => {
    const { engine, logout } = fakeEngine(0);
    expect(
      await deleteAccount(engine, auth({ ok: false, reason: 'offline' }), {
        load: async () => SESSION,
      }),
    ).toBe('offline');
    expect(logout).not.toHaveBeenCalled();
  });

  it('a server error: nothing is wiped', async () => {
    const { engine, logout } = fakeEngine(0);
    expect(
      await deleteAccount(engine, auth({ ok: false, reason: 'error' }), {
        load: async () => SESSION,
      }),
    ).toBe('error');
    expect(logout).not.toHaveBeenCalled();
  });

  it('unauthorized: renews the session through the engine and tries again', async () => {
    const { engine, logout, syncNow } = fakeEngine(0);
    const client = auth({ ok: false, reason: 'unauthorized' }, { ok: true });
    const load = jest
      .fn<() => Promise<AuthSession | null>>()
      .mockResolvedValueOnce(SESSION)
      .mockResolvedValueOnce({ ...SESSION, accessToken: 'token-2' });
    expect(await deleteAccount(engine, client, { load })).toBe('deleted');
    expect(syncNow).toHaveBeenCalledTimes(1);
    expect(client.deleteAccount).toHaveBeenNthCalledWith(2, 'token-2');
    expect(logout).toHaveBeenCalledWith({ force: true });
  });

  it('unauthorized twice: gives up without wiping', async () => {
    const { engine, logout } = fakeEngine(0);
    const client = auth(
      { ok: false, reason: 'unauthorized' },
      { ok: false, reason: 'unauthorized' },
    );
    expect(await deleteAccount(engine, client, { load: async () => SESSION })).toBe('unauthorized');
    expect(client.deleteAccount).toHaveBeenCalledTimes(2);
    expect(logout).not.toHaveBeenCalled();
  });

  it('no stored session counts as unauthorized', async () => {
    const { engine } = fakeEngine(0);
    const client = auth({ ok: true });
    expect(await deleteAccount(engine, client, { load: async () => null })).toBe('unauthorized');
    expect(client.deleteAccount).not.toHaveBeenCalled();
  });
});
