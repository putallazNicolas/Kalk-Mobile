import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import {
  createDomainServices,
  createInMemoryRepositories,
  type DomainServices,
  type Repositories,
} from '@gym/core';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ProgresoScreen from '../app/(tabs)/progreso';
import SummaryScreen from '../app/resumen/[workoutId]';
import { ResultNote } from '../components/ResultNote';
import { DataProvider } from '../data/DataProvider';

import { expectNoBareSets } from './noBareSets';
import { routeParams } from './routerMock';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);

const METRICS = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};
const wait = (ms = 0) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

let clock = 0;
beforeEach(() => {
  clock = new Date().getTime() - 3 * 86_400_000;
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

const LONG =
  'Pesada, bajar a 45 la próxima. El asiento en 5 me queda mejor y el agarre un poco más ancho que ayer, ojo con el hombro izquierdo al final de la serie.';

/**
 * A finished free workout with Jalón al pecho 47,5 × 12 (note), Plancha 0:48 (note with an emoji) and
 * Press banca 80 × 6 (no note).
 */
async function finishedWorkout(repos: Repositories, services: DomainServices) {
  const catalog = await repos.exercises.list();
  const byName = (n: string) => catalog.find((e) => e.name === n)!;
  const free = await services.startFreeWorkout();
  const withEx = await services.addExercisesToWorkout(free.id, [
    byName('Jalón al pecho').id,
    byName('Plancha').id,
    byName('Press banca').id,
  ]);
  const [jalon, plancha, press] = withEx.exercises;
  await services.completeSet(jalon!.sets[0]!.id, { weightKg: 47.5, reps: 12 });
  await services.completeSet(plancha!.sets[0]!.id, { durationSeconds: 48 });
  await services.completeSet(press!.sets[0]!.id, { weightKg: 80, reps: 6 });
  await repos.workouts.updateWorkoutExercise(jalon!.id, { note: LONG });
  await repos.workouts.updateWorkoutExercise(plancha!.id, { note: 'Temblé al final 😮‍💨' });
  clock += 30 * 60_000;
  await services.finishWorkout(free.id);
  return { id: free.id, jalon: byName('Jalón al pecho'), plancha: byName('Plancha') };
}

describe('ResultNote', () => {
  it('renders nothing without a note and wraps a long one', async () => {
    await render(<ResultNote note="  " name="Jalón al pecho" variant="inline" />);
    expect(screen.queryByLabelText(/Nota de hoy/)).toBeNull();
    await render(<ResultNote note={LONG} name="Jalón al pecho" variant="box" />);
    expect(screen.getByLabelText(`Nota de hoy de Jalón al pecho: ${LONG}`)).toBeTruthy();
    expect(screen.getByText(LONG).props.numberOfLines).toBeUndefined();
  });
});

describe('notes in the results', () => {
  it('Resumen: each exercise note under its best set, in the table and in the detail', async () => {
    const repos = createInMemoryRepositories();
    const services = createDomainServices(repos, { now: () => new Date(clock) });
    const w = await finishedWorkout(repos, services);
    routeParams.current = { workoutId: w.id };
    await show(repos, <SummaryScreen />);
    expect(await screen.findByText('Mejor serie por ejercicio')).toBeTruthy();
    // Table (inline) and "Series" detail (box): two copies of each note; Press banca has none.
    expect(screen.getAllByText(LONG)).toHaveLength(2);
    expect(screen.getAllByText('Temblé al final 😮‍💨')).toHaveLength(2);
    expect(screen.queryAllByLabelText(/^Nota de hoy de Press banca/)).toHaveLength(0);
    // Sets with their units, a timed one, and no bare "n × n".
    expect(screen.getAllByText('47,5 kg × 12').length).toBeGreaterThan(0);
    expect(screen.getAllByText('0:48').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Series')).toBeTruthy();
    expectNoBareSets();
  });

  it('Resumen of a workout without notes has no Series detail', async () => {
    const repos = createInMemoryRepositories();
    const services = createDomainServices(repos, { now: () => new Date(clock) });
    const w = await finishedWorkout(repos, services);
    for (const e of (await repos.workouts.getById(w.id))!.exercises)
      await repos.workouts.updateWorkoutExercise(e.id, { note: null });
    routeParams.current = { workoutId: w.id };
    await show(repos, <SummaryScreen />);
    expect(await screen.findByText('Mejor serie por ejercicio')).toBeTruthy();
    expect(screen.queryByLabelText('Series')).toBeNull();
    expect(screen.queryByLabelText(/^Nota de hoy/)).toBeNull();
  });

  it('Progreso: the fixed note on top (saved with setNotes) and each session with its note', async () => {
    const repos = createInMemoryRepositories();
    const services = createDomainServices(repos, { now: () => new Date(clock) });
    const w = await finishedWorkout(repos, services);
    await repos.exercises.setNotes(w.jalon.id, 'Asiento en 4-5');
    await show(repos, <ProgresoScreen />);
    // The first exercise with history is selected: Jalón al pecho (catalog order may differ).
    await fireEvent.press(await screen.findByLabelText(/^Ejercicio: .* Cambiar$/));
    await wait(20);
    await fireEvent.press(screen.getAllByText('Jalón al pecho').at(-1)!);
    await wait(100);
    expect(screen.getByLabelText('Nota fija de Jalón al pecho: Asiento en 4-5')).toBeTruthy();
    expect(screen.getByText(LONG)).toBeTruthy();
    expect(screen.getAllByText('47,5 kg × 12').length).toBeGreaterThan(0);
    expectNoBareSets();

    // Tap → NoteComposer → Listo saves with setNotes.
    await fireEvent.press(screen.getByLabelText('Nota fija de Jalón al pecho: Asiento en 4-5'));
    await fireEvent.changeText(screen.getByLabelText('Nota fija'), 'Asiento en 5');
    await fireEvent.press(screen.getByLabelText('Listo'));
    await wait(20);
    expect((await repos.exercises.getById(w.jalon.id))!.notes).toBe('Asiento en 5');
    expect(screen.getByLabelText('Nota fija de Jalón al pecho: Asiento en 5')).toBeTruthy();
  });

  it('Progreso: a timed exercise shows its note under the session', async () => {
    const repos = createInMemoryRepositories();
    const services = createDomainServices(repos, { now: () => new Date(clock) });
    await finishedWorkout(repos, services);
    await show(repos, <ProgresoScreen />);
    await fireEvent.press(await screen.findByLabelText(/^Ejercicio: .* Cambiar$/));
    await wait(20);
    await fireEvent.press(screen.getAllByText('Plancha').at(-1)!);
    await wait(100);
    expect(screen.getByText('Temblé al final 😮‍💨')).toBeTruthy();
    expect(screen.getAllByText('0:48').length).toBeGreaterThan(0);
  });

  it('a deleted workout never shows its note', async () => {
    const repos = createInMemoryRepositories();
    const services = createDomainServices(repos, { now: () => new Date(clock) });
    const w = await finishedWorkout(repos, services);
    await repos.workouts.softDelete(w.id);
    await show(repos, <ProgresoScreen />);
    await wait(100);
    expect(screen.queryByText(LONG)).toBeNull();
    expect(screen.queryByText('Temblé al final 😮‍💨')).toBeNull();
  });
});
