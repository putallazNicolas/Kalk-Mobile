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
 * - allowance used and a server that answers: nothing starts, the AccountGate opens (`cuenta/pedido`);
 * - allowance used and no signal or no server: starts anyway and asks when the server answers.
 *   When the last contact did not confirm the server, a short `GET /health` decides first.
 * Resolves to `undefined` when nothing started (the gate opened, or `create` failed).
 */
export function useStartWorkout() {
  const router = useRouter();
  const engine = useSyncEngine();
  const readSnapshot = useReadSnapshot();

  return useCallback(
    async <T>(create: () => Promise<T | undefined>): Promise<StartedWorkout<T> | undefined> => {
      let decision = decideStart(readSnapshot());
      if (decision === 'startOffline') {
        // The last contact may be old: ask the server briefly. No answer: the workout starts.
        await engine.checkServer().catch(() => false);
        decision = decideStart(readSnapshot());
      }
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
