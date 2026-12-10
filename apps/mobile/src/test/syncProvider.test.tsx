import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { SyncSnapshot } from '@gym/core';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { AppState } from 'react-native';

import { SyncProvider, useSyncSnapshot, type SyncEngineLike } from '../lib/sync/SyncProvider';
import { useStartWorkout } from '../lib/sync/useStartWorkout';
import { router } from './routerMock';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);

const base: SyncSnapshot = {
  status: 'todoSubido',
  pending: 0,
  hasAccount: false,
  registroRequerido: false,
  guestWorkoutsUsed: 0,
};

/** The engine's observable surface, with spies for everything the app calls. */
function fakeEngine(initial: SyncSnapshot = base, server: { up: boolean } = { up: false }) {
  let snapshot = initial;
  const listeners = new Set<(s: SyncSnapshot) => void>();
  const engine = {
    getSnapshot: () => snapshot,
    subscribe: (listener: (s: SyncSnapshot) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start: jest.fn(async () => undefined),
    stop: jest.fn(),
    onForeground: jest.fn(),
    onWorkoutStarted: jest.fn(),
    login: jest.fn(async () => undefined),
    setPendingAccountGate: jest.fn(async (_on: boolean) => undefined),
    markWelcomeSeen: jest.fn(async () => undefined),
    // Like the engine: a server that answers makes registroRequerido follow the allowance.
    checkServer: jest.fn(async () => {
      snapshot = {
        ...snapshot,
        registroRequerido: server.up && !snapshot.hasAccount && snapshot.guestWorkoutsUsed >= 3,
      };
      return server.up;
    }),
  };
  return {
    engine: engine as unknown as SyncEngineLike & typeof engine,
    set(next: Partial<SyncSnapshot>) {
      snapshot = { ...snapshot, ...next };
      for (const listener of listeners) listener(snapshot);
    },
  };
}

function wrapperFor(engine: SyncEngineLike, preview: Partial<SyncSnapshot> | null = null) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <SyncProvider engine={engine} preview={preview}>
        {children}
      </SyncProvider>
    );
  };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('SyncProvider', () => {
  it('starts the engine with the app and stops it when it unmounts', async () => {
    const { engine } = fakeEngine();
    const view = await renderHook(() => useSyncSnapshot(), { wrapper: wrapperFor(engine) });
    expect(engine.start).toHaveBeenCalledTimes(1);
    await view.unmount();
    expect(engine.stop).toHaveBeenCalledTimes(1);
  });

  it('calls onForeground when the app becomes active, not when it goes to the background', async () => {
    const { engine } = fakeEngine();
    let handler: ((state: string) => void) | undefined;
    const remove = jest.fn();
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((
      _type: string,
      listener: (state: string) => void,
    ) => {
      handler = listener;
      return { remove };
    }) as unknown as typeof AppState.addEventListener);
    const view = await renderHook(() => useSyncSnapshot(), { wrapper: wrapperFor(engine) });
    await act(async () => handler?.('background'));
    expect(engine.onForeground).not.toHaveBeenCalled();
    await act(async () => handler?.('active'));
    expect(engine.onForeground).toHaveBeenCalledTimes(1);
    await view.unmount();
    expect(remove).toHaveBeenCalled();
  });

  it('useSyncSnapshot follows the engine', async () => {
    const fake = fakeEngine();
    const { result } = await renderHook(() => useSyncSnapshot(), {
      wrapper: wrapperFor(fake.engine),
    });
    expect(result.current.guestWorkoutsUsed).toBe(0);
    await act(async () => fake.set({ guestWorkoutsUsed: 2 }));
    expect(result.current.guestWorkoutsUsed).toBe(2);
  });

  it('the web preview override wins over the engine', async () => {
    const { engine } = fakeEngine();
    const { result } = await renderHook(() => useSyncSnapshot(), {
      wrapper: wrapperFor(engine, { guestWorkoutsUsed: 3, registroRequerido: true }),
    });
    expect(result.current.guestWorkoutsUsed).toBe(3);
    expect(result.current.registroRequerido).toBe(true);
  });

  it('outside the provider there is nothing to sync and nothing blocks', async () => {
    const { result } = await renderHook(() => useSyncSnapshot());
    expect(result.current.hasAccount).toBe(false);
    expect(result.current.guestWorkoutsUsed).toBe(0);
    expect(result.current.registroRequerido).toBe(false);
  });
});

describe('useStartWorkout', () => {
  const create = jest.fn(async () => ({ id: 'w1' }));

  it('starts and counts the workout while there is margin', async () => {
    const { engine } = fakeEngine({ ...base, guestWorkoutsUsed: 1 });
    const { result } = await renderHook(() => useStartWorkout(), { wrapper: wrapperFor(engine) });
    const started = await result.current(create);
    expect(started).toEqual({ workout: { id: 'w1' }, offlineNotice: false });
    expect(engine.onWorkoutStarted).toHaveBeenCalledTimes(1);
    expect(engine.setPendingAccountGate).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('opens the AccountGate instead of starting the 4th with signal', async () => {
    const { engine } = fakeEngine({ ...base, guestWorkoutsUsed: 3, registroRequerido: true });
    const { result } = await renderHook(() => useStartWorkout(), { wrapper: wrapperFor(engine) });
    const started = await result.current(create);
    expect(started).toBeUndefined();
    expect(create).not.toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith('/cuenta/pedido');
    expect(engine.onWorkoutStarted).not.toHaveBeenCalled();
  });

  it('starts the 4th offline, flags the gate and asks for the notice', async () => {
    const { engine } = fakeEngine({ ...base, guestWorkoutsUsed: 3, registroRequerido: false });
    const { result } = await renderHook(() => useStartWorkout(), { wrapper: wrapperFor(engine) });
    const started = await result.current(create);
    expect(started).toEqual({ workout: { id: 'w1' }, offlineNotice: true });
    expect(engine.onWorkoutStarted).toHaveBeenCalledTimes(1);
    expect(engine.setPendingAccountGate).toHaveBeenCalledWith(true);
    expect(router.push).not.toHaveBeenCalled();
  });

  it('with signal and no server it starts: asks the server once and does not block', async () => {
    const { engine } = fakeEngine({ ...base, guestWorkoutsUsed: 3 }, { up: false });
    const { result } = await renderHook(() => useStartWorkout(), { wrapper: wrapperFor(engine) });
    await expect(result.current(create)).resolves.toMatchObject({ offlineNotice: true });
    expect(engine.checkServer).toHaveBeenCalledTimes(1);
    expect(router.push).not.toHaveBeenCalled();
  });

  it('with signal and a server that answers now it asks for the account', async () => {
    const { engine } = fakeEngine({ ...base, guestWorkoutsUsed: 3 }, { up: true });
    const { result } = await renderHook(() => useStartWorkout(), { wrapper: wrapperFor(engine) });
    await expect(result.current(create)).resolves.toBeUndefined();
    expect(engine.checkServer).toHaveBeenCalledTimes(1);
    expect(create).not.toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith('/cuenta/pedido');
  });

  it('starts even if checking the server throws', async () => {
    const { engine } = fakeEngine({ ...base, guestWorkoutsUsed: 3 });
    engine.checkServer.mockRejectedValueOnce(new Error('boom'));
    const { result } = await renderHook(() => useStartWorkout(), { wrapper: wrapperFor(engine) });
    await expect(result.current(create)).resolves.toMatchObject({ offlineNotice: true });
  });

  it('still starts offline when flagging the gate fails', async () => {
    const { engine } = fakeEngine({ ...base, guestWorkoutsUsed: 3 });
    engine.setPendingAccountGate.mockRejectedValueOnce(new Error('disk'));
    const { result } = await renderHook(() => useStartWorkout(), { wrapper: wrapperFor(engine) });
    await expect(result.current(create)).resolves.toMatchObject({ offlineNotice: true });
  });

  it('does not count a workout that failed to start', async () => {
    const { engine } = fakeEngine();
    const { result } = await renderHook(() => useStartWorkout(), { wrapper: wrapperFor(engine) });
    await expect(result.current(async () => undefined)).resolves.toBeUndefined();
    await waitFor(() => expect(engine.onWorkoutStarted).not.toHaveBeenCalled());
  });

  it('reads the snapshot at press time, not at render time', async () => {
    const fake = fakeEngine({ ...base, guestWorkoutsUsed: 2 });
    const { result } = await renderHook(() => useStartWorkout(), {
      wrapper: wrapperFor(fake.engine),
    });
    const start = result.current;
    fake.set({ guestWorkoutsUsed: 3, registroRequerido: true });
    await expect(start(create)).resolves.toBeUndefined();
    expect(router.push).toHaveBeenCalledWith('/cuenta/pedido');
  });
});
