import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { WorkoutOnlyInAccountError, type WorkoutDownloadResult } from '@gym/core';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Alert } from 'react-native';

import { attempt, ONLY_IN_ACCOUNT_TEXT } from '../lib/errors';
import { SyncProvider, type SyncEngineLike } from '../lib/sync/SyncProvider';
import { downloadState, useWorkoutDownload } from '../lib/sync/useWorkoutDownload';

function engineWith(downloadWorkout: (id: string) => Promise<WorkoutDownloadResult>) {
  return {
    getSnapshot: () => ({
      status: 'todoSubido',
      pending: 0,
      hasAccount: true,
      registroRequerido: false,
      guestWorkoutsUsed: 0,
    }),
    subscribe: () => () => undefined,
    start: jest.fn(async () => undefined),
    stop: jest.fn(),
    onForeground: jest.fn(),
    onWorkoutStarted: jest.fn(),
    login: jest.fn(async () => undefined),
    setPendingAccountGate: jest.fn(async () => undefined),
    markWelcomeSeen: jest.fn(async () => undefined),
    acknowledgeMerged: jest.fn(async () => undefined),
    downloadWorkout: jest.fn(downloadWorkout),
  };
}

function setup(
  engine: ReturnType<typeof engineWith>,
  options: { onlyInAccount?: boolean; online?: boolean } = {},
) {
  const onReady = jest.fn();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <SyncProvider engine={engine as unknown as SyncEngineLike} preview={null}>
      {children}
    </SyncProvider>
  );
  const view = renderHook(
    (props: { onlyInAccount: boolean; online: boolean }) =>
      useWorkoutDownload('w1', props.onlyInAccount, props.online, onReady),
    {
      wrapper,
      initialProps: {
        onlyInAccount: options.onlyInAccount ?? true,
        online: options.online ?? true,
      },
    },
  );
  return { view, onReady };
}

beforeEach(() => {
  jest.restoreAllMocks();
});

describe('downloadState', () => {
  it.each<[WorkoutDownloadResult, string]>([
    ['downloaded', 'ready'],
    ['alreadyLocal', 'ready'],
    ['offline', 'offline'],
    ['notFound', 'notFound'],
    ['error', 'error'],
  ])('%s → %s', (result, state) => {
    expect(downloadState(result)).toBe(state);
  });
});

describe('opening an old workout that is only in the account', () => {
  it('with signal: loading, then downloaded and the screen reloads it', async () => {
    let finish: (r: WorkoutDownloadResult) => void = () => undefined;
    const engine = engineWith(() => new Promise((resolve) => (finish = resolve)));
    const { view, onReady } = setup(engine);
    const { result } = await view;
    expect(result.current.state).toBe('downloading');
    expect(engine.downloadWorkout).toHaveBeenCalledWith('w1');
    await act(async () => finish('downloaded'));
    expect(result.current.state).toBe('ready');
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('with signal but already complete on the phone: ready', async () => {
    const { view } = setup(engineWith(async () => 'alreadyLocal'));
    const { result } = await view;
    await waitFor(() => expect(result.current.state).toBe('ready'));
  });

  it('offline: the digest view, and the engine is not even asked', async () => {
    const engine = engineWith(async () => 'downloaded');
    const { view, onReady } = setup(engine, { online: false });
    const { result } = await view;
    expect(result.current.state).toBe('offline');
    expect(engine.downloadWorkout).not.toHaveBeenCalled();
    expect(onReady).not.toHaveBeenCalled();
  });

  it('the engine says offline (signal lost on the way): offline, nothing reloads', async () => {
    const { view, onReady } = setup(engineWith(async () => 'offline'));
    const { result } = await view;
    await waitFor(() => expect(result.current.state).toBe('offline'));
    expect(onReady).not.toHaveBeenCalled();
  });

  it('not found: the account no longer has it', async () => {
    const { view } = setup(engineWith(async () => 'notFound'));
    const { result } = await view;
    await waitFor(() => expect(result.current.state).toBe('notFound'));
  });

  it('error and a thrown error both end in error, and retry asks again', async () => {
    const engine = engineWith(async () => 'error');
    const { view } = setup(engine);
    const { result } = await view;
    await waitFor(() => expect(result.current.state).toBe('error'));
    engine.downloadWorkout.mockRejectedValueOnce(new Error('boom'));
    await act(async () => result.current.retry());
    await waitFor(() => expect(engine.downloadWorkout).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.state).toBe('error'));
  });

  it('comes back online: it downloads then', async () => {
    const engine = engineWith(async () => 'downloaded');
    const { view } = setup(engine, { online: false });
    const { result, rerender } = await view;
    expect(result.current.state).toBe('offline');
    await rerender({ onlyInAccount: true, online: true });
    await waitFor(() => expect(result.current.state).toBe('ready'));
  });

  it('a workout that is on the phone does nothing', async () => {
    const engine = engineWith(async () => 'downloaded');
    const { view } = setup(engine, { onlyInAccount: false });
    const { result } = await view;
    expect(result.current.state).toBe('idle');
    expect(engine.downloadWorkout).not.toHaveBeenCalled();
  });
});

describe('editing a workout that is only in the account never crashes', () => {
  it('attempt() turns WorkoutOnlyInAccountError into the S11 text, not an exception', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const result = await attempt(async () => {
      throw new WorkoutOnlyInAccountError(['w1']);
    });
    expect(result).toBeUndefined();
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith('Todavía en la nube', ONLY_IN_ACCOUNT_TEXT);
  });

  it('any other error keeps the generic alert', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await attempt(async () => {
      throw new Error('disk full');
    });
    expect(alert).toHaveBeenCalledWith('No se pudo completar', 'disk full');
  });
});
