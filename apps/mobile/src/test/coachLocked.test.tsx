import { describe, expect, it, jest } from '@jest/globals';
import { createInMemoryRepositories, type Repositories } from '@gym/core';
import { act, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import RoutineScreen from '../app/rutina/[routineId]';
import { DataProvider } from '../data/DataProvider';

import { routeParams } from './routerMock';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);

const METRICS = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));

async function renderScreen(repos: Repositories, ui: ReactElement) {
  await render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <DataProvider repositories={repos}>{ui}</DataProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
  await settle();
}

/** A routine with two days; `byCoach` makes it an assigned (read-only) program. */
async function routineWithDays(byCoach: boolean) {
  const repos = createInMemoryRepositories();
  const routine = await repos.routines.create({ name: 'Fuerza' });
  await repos.routines.addDay(routine.id, { name: 'Día A' });
  await repos.routines.addDay(routine.id, { name: 'Día B' });
  if (byCoach) {
    const snapshot = await repos.backup.snapshot();
    await repos.backup.restore({
      ...snapshot,
      routines: snapshot.routines.map((r) =>
        r.id === routine.id ? { ...r, authorId: 'coach-1', authorName: 'Lucía' } : r,
      ),
    });
  }
  return { repos, routine };
}

describe('an assigned program (read-only)', () => {
  it('hides rename, reorder, delete and add-day, and says who built it', async () => {
    const { repos, routine } = await routineWithDays(true);
    routeParams.current = { routineId: routine.id };
    await renderScreen(repos, <RoutineScreen />);
    await screen.findByText('Día A', { exact: false });

    expect(screen.getByText('Fuerza')).toBeTruthy();
    expect(screen.getByText('Armado por Lucía. No se puede editar.')).toBeTruthy();
    expect(screen.queryByLabelText('Nombre de la rutina')).toBeNull();
    expect(screen.queryByLabelText('Subir Día B')).toBeNull();
    expect(screen.queryByLabelText('Bajar Día A')).toBeNull();
    expect(screen.queryByLabelText('Eliminar Día A')).toBeNull();
    expect(screen.queryByText('Agregar día')).toBeNull();
    // the days still open and the program still activates
    expect(screen.getByLabelText('Rutina activa')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Día A/ })).toBeTruthy();
  });

  it('keeps every edit action on a routine of your own', async () => {
    const { repos, routine } = await routineWithDays(false);
    routeParams.current = { routineId: routine.id };
    await renderScreen(repos, <RoutineScreen />);
    await screen.findByText('Día A', { exact: false });

    expect(screen.getByLabelText('Subir Día B')).toBeTruthy();
    expect(screen.getByLabelText('Eliminar Día A')).toBeTruthy();
    expect(screen.getByText('Agregar día')).toBeTruthy();
    expect(screen.queryByText(/Armado por/)).toBeNull();
  });
});
