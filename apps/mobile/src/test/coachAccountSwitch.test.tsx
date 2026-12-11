import { describe, expect, it } from '@jest/globals';
import { createCoachCache, createInMemoryRepositories, type SyncSnapshot } from '@gym/core';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';

import { DataProvider } from '../data/DataProvider';
import { CoachProvider, useCoach } from '../lib/coach/CoachProvider';
import { pendingNotice, rememberCoach } from '../lib/coach/cutNotice';
import { idleSyncEngine, type SyncEngineLike } from '../lib/sync/SyncProvider';

/** «Soy profe» belongs to the account: one phone, Cerrar sesión, another account (the owner's bug). */
function fakeEngine() {
  const listeners = new Set<(s: SyncSnapshot) => void>();
  let snapshot: SyncSnapshot = { ...idleSyncEngine.getSnapshot(), hasAccount: true };
  const engine: SyncEngineLike = {
    ...idleSyncEngine,
    getSnapshot: () => snapshot,
    subscribe: (l: (s: SyncSnapshot) => void) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
  };
  return {
    engine,
    emit(next: Partial<SyncSnapshot>) {
      snapshot = { ...snapshot, ...next };
      listeners.forEach((l) => l(snapshot));
    },
  };
}

function Tabs() {
  const { coachMode } = useCoach();
  return <Text>{coachMode ? 'Alumnos tab' : 'sin Alumnos'}</Text>;
}

describe('coach mode follows the account', () => {
  it('shows the signed-in account value, resets on sign-out and never keeps the old coach state', async () => {
    const repos = createInMemoryRepositories({ seed: false });
    const cache = createCoachCache();
    const { engine, emit } = fakeEngine();
    await repos.settings.update({ coachMode: true });
    await rememberCoach({ userId: 'c1', name: 'Lucía' });
    await cache.load('students:x', async () => ({ ok: true, data: 1 }) as never);

    await render(
      <DataProvider repositories={repos}>
        <CoachProvider engine={engine} cache={cache}>
          <Tabs />
        </CoachProvider>
      </DataProvider>,
    );
    expect(await screen.findByText('Alumnos tab')).toBeTruthy();

    // Cerrar sesión: the engine wipes the settings and reports no account.
    await repos.settings.update({ coachMode: false });
    await act(async () => emit({ hasAccount: false }));
    await waitFor(() => expect(screen.getByText('sin Alumnos')).toBeTruthy());
    expect(cache.peek('students:x')).toBeNull();
    expect(await pendingNotice()).toEqual([]);

    // The student logs in: the pull lands and the engine reports; still no Alumnos tab.
    await act(async () => emit({ hasAccount: true }));
    expect(screen.getByText('sin Alumnos')).toBeTruthy();

    // Back to the coach: as soon as the account's setting arrives the tab is back.
    await act(async () => emit({ hasAccount: false }));
    await repos.settings.update({ coachMode: true });
    await act(async () => emit({ hasAccount: true }));
    await waitFor(() => expect(screen.getByText('Alumnos tab')).toBeTruthy());
  });
});
