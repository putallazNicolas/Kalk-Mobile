import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { createDomainServices, createInMemoryRepositories, type Repositories } from '@gym/core';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ProgresoScreen from '../app/(tabs)/progreso';
import SummaryScreen from '../app/resumen/[workoutId]';
import { AccessoryMark } from '../components/AccessoryMark';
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
const STRAPS = 'seed-accessory-straps';
const BELT = 'seed-accessory-belt';

const wait = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

let clock = 0;
beforeEach(() => {
  clock = new Date().getTime() - 3 * 86_400_000;
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
  routeParams.current = {};
});
afterEach(() => {
  jest.restoreAllMocks();
});

async function renderWith(repos: Repositories, ui: ReactElement) {
  await render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <DataProvider repositories={repos}>{ui}</DataProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
  await wait(50);
}

/**
 * Two Peso muerto rumano sessions with accessories tracked. The first: 110 × 10 with nothing,
 * 100 × 10 with straps and 100 × 9 with straps and belt. The second: 105 × 10 with straps and belt
 * (a record for that combination, not an absolute one) and 100 × 8 with nothing.
 */
async function history(enabled: boolean) {
  const repos = createInMemoryRepositories();
  const services = createDomainServices(repos, { now: () => new Date(clock) });
  await repos.settings.update({ accessoriesEnabled: enabled });
  const rdl = (await repos.exercises.list()).find((e) => e.name === 'Peso muerto rumano')!;
  const sessions: { weightKg: number; reps: number; accessoryIds: string[] }[][] = [
    [
      { weightKg: 110, reps: 10, accessoryIds: [] },
      { weightKg: 100, reps: 10, accessoryIds: [STRAPS] },
      { weightKg: 100, reps: 9, accessoryIds: [STRAPS, BELT] },
    ],
    [
      { weightKg: 105, reps: 10, accessoryIds: [STRAPS, BELT] },
      { weightKg: 100, reps: 8, accessoryIds: [] },
    ],
  ];
  const ids: string[] = [];
  for (const sets of sessions) {
    const w = await repos.workouts.create({
      kind: 'free',
      name: 'Piernas A',
      startedAt: new Date(clock).toISOString(),
      accessoriesTracked: true,
      exercises: [
        {
          exerciseId: rdl.id,
          plannedSets: sets.length,
          plannedReps: '10',
          plannedSetReps: sets.map(() => '10'),
          sets,
        },
      ],
    });
    for (const [i, s] of w.exercises[0]!.sets.entries())
      await services.completeSet(s.id, { weightKg: sets[i]!.weightKg, reps: sets[i]!.reps });
    clock += 3_600_000;
    await services.finishWorkout(w.id);
    ids.push(w.id);
    clock += 86_400_000;
  }
  return { repos, ids };
}

describe('AccessoryMark', () => {
  it('joins the names and renders nothing without accessories', async () => {
    await render(<AccessoryMark names={['Straps', 'Cinturón']} />);
    expect(screen.getByText('Straps · Cinturón')).toBeTruthy();
    await render(<AccessoryMark names={[]} />);
    expect(screen.toJSON()).toBeNull();
  });
});

describe('Resumen with accessories (design/AC3)', () => {
  it('marks the best set, shows the combination PR and each set with its accessories', async () => {
    const { repos, ids } = await history(true);
    routeParams.current = { workoutId: ids[1]! };
    await renderWith(repos, <SummaryScreen />);
    // Best set (105 × 10) used straps and belt: mark under the name in the table and the PR row.
    expect((await screen.findAllByLabelText('Con Straps y Cinturón')).length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText('Récord personal').length).toBeGreaterThan(0);
    // Per-set detail: set 1 with both, set 2 with nothing.
    expect(screen.getByLabelText('Series con accesorios')).toBeTruthy();
    expect(screen.getByText('100 kg × 8')).toBeTruthy();
  });

  it('with the switch off there is no mark, no combination PR and no per-set detail', async () => {
    const { repos, ids } = await history(false);
    routeParams.current = { workoutId: ids[1]! };
    await renderWith(repos, <SummaryScreen />);
    expect(await screen.findByText('Mejor serie por ejercicio')).toBeTruthy();
    expect(screen.queryByLabelText(/^Con /)).toBeNull();
    expect(screen.queryByLabelText('Récord personal')).toBeNull();
    expect(screen.queryByLabelText('Series con accesorios')).toBeNull();
  });
});

describe('Progreso filter by accessory (AC-4b)', () => {
  it('shows "Todas · Con · Sin" and filters the sessions', async () => {
    const { repos } = await history(true);
    await renderWith(repos, <ProgresoScreen />);
    // Straps and Cinturón were used in some sets and not in others: one chip each.
    expect(await screen.findByText('Con straps')).toBeTruthy();
    expect(screen.getByText('Sin straps')).toBeTruthy();
    expect(screen.getByText('Todas')).toBeTruthy();
    expect(screen.getAllByText('110 kg × 10').length).toBeGreaterThan(0);

    await fireEvent.press(screen.getByText('Con straps'));
    await wait(50);
    // With straps the first session's best is 100 × 10 and 110 × 10 is gone.
    expect(screen.queryAllByText('110 kg × 10')).toHaveLength(0);
    expect(screen.getAllByText('105 kg × 10').length).toBeGreaterThan(0);

    await fireEvent.press(screen.getByText('Cinturón'));
    await wait(50);
    expect(screen.getByText('Con cinturón')).toBeTruthy();
  });

  it('with the switch off there is no filter', async () => {
    const { repos } = await history(false);
    await renderWith(repos, <ProgresoScreen />);
    expect((await screen.findAllByText('110 kg × 10')).length).toBeGreaterThan(0);
    expect(screen.queryByText('Con straps')).toBeNull();
    expect(screen.queryByText('Todas')).toBeNull();
  });
});
