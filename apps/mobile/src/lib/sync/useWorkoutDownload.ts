import type { WorkoutDownloadResult } from '@gym/core';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useSyncEngine } from './SyncProvider';

/**
 * Opening a workout that is only in the account (the cloud in the history and in Progreso, S11):
 * - `idle`: it is on this phone, nothing to do.
 * - `downloading`: signal, bringing it complete.
 * - `ready`: downloaded (or it already was): reload it, it can be edited.
 * - `offline`: no signal: the digest view plus the notice.
 * - `notFound`: the account no longer has it (deleted elsewhere): digest view plus a notice.
 * - `error`: the download failed: digest view, notice and "Reintentar".
 */
export type DownloadState = 'idle' | 'downloading' | 'ready' | 'offline' | 'notFound' | 'error';

export const OFFLINE_WORKOUT_TEXT =
  'Sin señal. Los entrenos con nube están en tu cuenta: se abren cuando vuelva.';
export const NOT_FOUND_WORKOUT_TEXT = 'Este entreno ya no está en tu cuenta.';
export const ERROR_WORKOUT_TEXT = 'No pudimos bajar el entreno. Probá de nuevo.';

export function downloadState(result: WorkoutDownloadResult): DownloadState {
  switch (result) {
    case 'downloaded':
    case 'alreadyLocal':
      return 'ready';
    case 'offline':
      return 'offline';
    case 'notFound':
      return 'notFound';
    case 'error':
      return 'error';
  }
}

/**
 * Brings `workoutId` complete when it is only in the account. `onlyInAccount` is the mark the
 * screen read; `online` is the phone's signal (without it, the engine is not even asked).
 */
export function useWorkoutDownload(
  workoutId: string,
  onlyInAccount: boolean,
  online: boolean,
  onReady: () => void,
): { state: DownloadState; retry: () => void } {
  const engine = useSyncEngine();
  const [attempt, setAttempt] = useState(0);
  const key = `${workoutId}:${attempt}`;
  const [done, setDone] = useState<{ key: string; state: DownloadState } | null>(null);
  const ready = useRef(onReady);
  useEffect(() => {
    ready.current = onReady;
  });

  useEffect(() => {
    if (!onlyInAccount || !online) return;
    let alive = true;
    engine.downloadWorkout(workoutId).then(
      (result) => {
        if (!alive) return;
        const state = downloadState(result);
        setDone({ key, state });
        if (state === 'ready') ready.current();
      },
      () => {
        if (alive) setDone({ key, state: 'error' });
      },
    );
    return () => {
      alive = false;
    };
  }, [engine, workoutId, onlyInAccount, online, key]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  let state: DownloadState;
  if (!onlyInAccount)
    state = done?.key.startsWith(`${workoutId}:`) && done.state === 'ready' ? 'ready' : 'idle';
  else if (!online) state = 'offline';
  else state = done?.key === key ? done.state : 'downloading';
  return { state, retry };
}
