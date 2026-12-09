import { useRouter } from 'expo-router';
import { useCallback } from 'react';

import { decideStart } from './margin';
import { useReadSnapshot, useSyncEngine } from './SyncProvider';

export interface StartedWorkout<T> {
  workout: T;
  /** Started with no signal over the allowance: Entrenando shows the 4 s notice (design/A7 phone 4). */
  offlineNotice: boolean;
}

/**
 * Wraps every way of starting a workout with the margin of design/A7:
 * - allowance left or an account: starts, and counts it (`onWorkoutStarted`);
 * - allowance used and signal: nothing starts, the AccountGate opens (`cuenta/pedido`);
 * - allowance used and no signal: starts anyway and remembers to ask when the signal is back.
 * Resolves to `undefined` when nothing started (the gate opened, or `create` failed).
 */
export function useStartWorkout() {
  const router = useRouter();
  const engine = useSyncEngine();
  const readSnapshot = useReadSnapshot();

  return useCallback(
    async <T>(create: () => Promise<T | undefined>): Promise<StartedWorkout<T> | undefined> => {
      const decision = decideStart(readSnapshot());
      if (decision === 'gate') {
        router.push('/cuenta/pedido');
        return undefined;
      }
      const workout = await create();
      if (workout === undefined) return undefined;
      engine.onWorkoutStarted();
      if (decision === 'startOffline') {
        // Never blocks the workout: if this fails, the next start still asks (with signal).
        await engine.setPendingAccountGate(true).catch(() => undefined);
      }
      return { workout, offlineNotice: decision === 'startOffline' };
    },
    [engine, readSnapshot, router],
  );
}
