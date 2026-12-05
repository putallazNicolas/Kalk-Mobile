import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import {
  createDomainServices,
  createInMemoryRepositories,
  type DomainServices,
  type Repositories,
} from '@gym/core';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import PerfilScreen from '../app/(tabs)/perfil';
import ProgresoScreen from '../app/(tabs)/progreso';
import SummaryScreen from '../app/resumen/[workoutId]';
import { ActiveWorkout } from '../components/workout/ActiveWorkout';
import { DataProvider } from '../data/DataProvider';
import { needsWeight } from '../lib/weightRule';

import { expectNoBareSets } from './noBareSets';
import { routeParams } from './routerMock';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);
jest.mock('../components/workout/RestTimerBar', () => ({ RestTimerBar: () => null }));
jest.mock('../lib/useNow', () => ({ useNow: () => Date.now() }));

const METRICS = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};
const STRAPS = 'seed-accessory-straps';
const wait = (ms = 0) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

let clock = 0;
beforeEach(() => {
  clock = new Date().getTime() - 2 * 86_400_000;
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
  routeParams.current = {};
});
afterEach(() => {
  jest.restoreAllMocks();
});

async function show(repos: Repositories, ui: ReactElement) {
  const view = await render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <DataProvider repositories={repos}>{ui}</DataProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
  await wait(50);
  return view;
}

/** A one-day routine with "Jalón al pecho" × 3, started now. */
async function startJalon(repos: Repositories, services: DomainServices) {
  const catalog = await repos.exercises.list();
  const jalon = catalog.find((e) => e.name === 'Jalón al pecho')!;
  const routine = await repos.routines.create({ name: 'Espalda' });
  const day = await repos.routines.addDay(routine.id, { name: 'Tirón' });
  await repos.routines.addPlannedExercises(day.id, [
    { exerciseId: jalon.id, plannedSets: [{ reps: '10' }, { reps: '10' }, { reps: '10' }] },
  ]);
  await repos.routines.setActive(routine.id);
  const workout = await services.startWorkoutFromDay(day.id);
  const entrenando = (
    <ActiveWorkout
      initial={workout}
      names={Object.fromEntries(catalog.map((e) => [e.id, e.name]))}
      previous={{}}
      bests={{}}
      unit="kg"
      restTimerEnabled={false}
      restNotifications="off"
      needsWeight={Object.fromEntries(catalog.map((e) => [e.id, needsWeight(e)]))}
    />
  );
  return { workout, entrenando };
}

async function sets(repos: Repositories, workoutId: string) {
  return (await repos.workouts.getById(workoutId))!.exercises[0]!.sets;
}

async function completeSet(n: number, kg: string) {
  await fireEvent.changeText(screen.getByLabelText(`Kg, serie ${n}`), kg);
  await fireEvent.press(screen.getByLabelText(`Completar serie ${n}`));
  await wait(20);
}

describe("accessories smoke: the owner's case", () => {
  it('Perfil → Entrenando → Resumen → Progreso, then the switch off hides everything', async () => {
    const repos = createInMemoryRepositories();
    const services = createDomainServices(repos, { now: () => new Date(clock) });

    // 1. Perfil: switch on, tick Straps and Muñequeras.
    let view = await show(repos, <PerfilScreen />);
    await fireEvent.press(await screen.findByLabelText('Accesorios por serie'));
    await wait(20);
    await fireEvent.press(await screen.findByLabelText('Straps'));
    await fireEvent.press(screen.getByLabelText('Muñequeras'));
    await wait(20);
    expect(screen.getByText('2 elegidos')).toBeTruthy();
    await view.unmount();

    // 2. Entrenando: Jalón al pecho, never done: Straps on in the three sets.
    const { workout, entrenando } = await startJalon(repos, services);
    view = await show(repos, entrenando);
    expect((await sets(repos, workout.id)).map((s) => s.accessoryIds)).toEqual([
      [STRAPS],
      [STRAPS],
      [STRAPS],
    ]);
    const strip = () => within(screen.getByTestId('accessory-strip'));
    // A pull shows Straps (Muñequeras belongs to pushes; Magnesio is not ticked).
    expect(strip().getAllByRole('switch')).toHaveLength(1);
    expect(strip().getByRole('switch', { name: 'Straps' }).props.accessibilityState).toMatchObject({
      checked: true,
    });

    // 3. Sets 1–2 done with straps; Straps off on set 3 only; set 3 done.
    await completeSet(1, '60');
    await completeSet(2, '60');
    await fireEvent.press(strip().getByRole('switch', { name: 'Straps' }));
    await wait(20);
    await completeSet(3, '55');
    const done = await sets(repos, workout.id);
    expect(done.map((s) => s.accessoryIds ?? [])).toEqual([[STRAPS], [STRAPS], []]);
    expect(done.every((s) => s.completed)).toBe(true);
    expectNoBareSets();
    await view.unmount();
    clock += 30 * 60_000;
    await services.finishWorkout(workout.id);

    // 4. Resumen: the best set (60 × 10) carries the STRAPS mark, and the SERIES section shows.
    routeParams.current = { workoutId: workout.id };
    view = await show(repos, <SummaryScreen />);
    expectNoBareSets();
    expect((await screen.findAllByLabelText('Con Straps')).length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Series con accesorios')).toBeTruthy();
    await view.unmount();

    // 5. Progreso of Jalón: "Todas · Con straps · Sin straps", and "Con straps" filters.
    routeParams.current = {};
    view = await show(repos, <ProgresoScreen />);
    expectNoBareSets();
    expect(await screen.findByText('Con straps')).toBeTruthy();
    expect(screen.getByText('Todas')).toBeTruthy();
    expect(screen.getByText('Sin straps')).toBeTruthy();
    expect(screen.getAllByText('60 kg × 10').length).toBeGreaterThan(0);
    await fireEvent.press(screen.getByText('Sin straps'));
    await wait(50);
    expect(screen.getAllByText('55 kg × 10').length).toBeGreaterThan(0);
    expect(screen.queryAllByText('60 kg × 10')).toHaveLength(0);
    await fireEvent.press(screen.getByText('Con straps'));
    await wait(50);
    expect(screen.getAllByText('60 kg × 10').length).toBeGreaterThan(0);
    await view.unmount();

    // 6. Switch off in Perfil: nothing about accessories in Entrenando, Resumen or Progreso.
    view = await show(repos, <PerfilScreen />);
    await fireEvent.press(await screen.findByLabelText('Accesorios por serie'));
    await wait(20);
    expect((await repos.settings.get()).accessoriesEnabled).toBe(false);
    await view.unmount();

    clock += 86_400_000;
    const second = await startJalon(repos, services);
    view = await show(repos, second.entrenando);
    expect(screen.getByLabelText('Kg, serie 1')).toBeTruthy();
    expect(screen.queryByTestId('accessory-strip')).toBeNull();
    expect(screen.queryAllByRole('switch')).toHaveLength(0);
    expect(screen.queryByLabelText(/^Con /)).toBeNull();
    expect(screen.queryByText(/straps/i)).toBeNull();
    await view.unmount();

    routeParams.current = { workoutId: workout.id };
    view = await show(repos, <SummaryScreen />);
    expect(await screen.findByText('Mejor serie por ejercicio')).toBeTruthy();
    expect(screen.queryByLabelText(/^Con /)).toBeNull();
    expect(screen.queryByLabelText('Series con accesorios')).toBeNull();
    expect(screen.queryByText(/straps/i)).toBeNull();
    await view.unmount();

    routeParams.current = {};
    await show(repos, <ProgresoScreen />);
    expect((await screen.findAllByText('60 kg × 10')).length).toBeGreaterThan(0);
    expect(screen.queryByText('Todas')).toBeNull();
    expect(screen.queryByText(/straps/i)).toBeNull();
  });
});
