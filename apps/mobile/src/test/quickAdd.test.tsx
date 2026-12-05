import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import {
  createDomainServices,
  createInMemoryRepositories,
  type DomainServices,
  type Repositories,
} from '@gym/core';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import QuickAddSheet from '../app/agregar-ejercicio';
import { ConfirmHost } from '../components/ConfirmDialog';
import { UndoToastHost } from '../components/UndoToast';
import { DataProvider } from '../data/DataProvider';

import { router, routeParams } from './routerMock';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);

const METRICS = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};

interface Fx {
  repos: Repositories;
  services: DomainServices;
}

function fx(): Fx {
  const repos = createInMemoryRepositories();
  return { repos, services: createDomainServices(repos) };
}

async function renderSheet({ repos }: Fx) {
  await render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <DataProvider repositories={repos}>
          <QuickAddSheet />
          <ConfirmHost />
          <UndoToastHost />
        </DataProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
}

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));

/** A finished free workout: `name` done in `sets` sets of 10 × 30 kg. */
async function history(f: Fx, name: string, sets: number) {
  const exercise = (await f.repos.exercises.list()).find((e) => e.name === name)!;
  const free = await f.services.startFreeWorkout();
  const withExercise = await f.services.addExercisesToWorkout(free.id, [exercise.id]);
  const first = withExercise.exercises[0]!;
  for (let i = 1; i < sets; i += 1) await f.repos.workouts.addSet(first.id);
  const detail = (await f.repos.workouts.getById(free.id))!;
  for (const set of detail.exercises[0]!.sets)
    await f.services.completeSet(set.id, { weightKg: 30, reps: 10 });
  await f.services.finishWorkout(free.id);
  return exercise;
}

async function workoutOf(f: Fx, id: string) {
  return (await f.repos.workouts.getById(id))!;
}

describe('QuickAddSheet', () => {
  beforeEach(() => {
    router.back.mockClear();
    router.replace.mockClear();
  });

  it("shows the recents and one tap adds the exercise with the last time's sets", async () => {
    const f = fx();
    const done = await history(f, 'Press banca', 3);
    const active = await f.services.startFreeWorkout();
    routeParams.current = { workoutId: active.id };
    await renderSheet(f);
    expect(await screen.findByText('Recientes')).toBeTruthy();
    expect(screen.getByText(/3 series · 30 kg × 10/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(`Agregar ${done.name}`));
    await settle();
    const after = await workoutOf(f, active.id);
    expect(after.exercises).toHaveLength(1);
    expect(after.exercises[0]!.exerciseId).toBe(done.id);
    expect(after.exercises[0]!.sets).toHaveLength(3);
    expect(router.back).toHaveBeenCalled();
    expect(screen.getByText(new RegExp(`${done.name}: 3 series como el`))).toBeTruthy();
  });

  it('"Deshacer" removes the added exercise', async () => {
    const f = fx();
    const done = await history(f, 'Press banca', 1);
    const active = await f.services.startFreeWorkout();
    routeParams.current = { workoutId: active.id };
    await renderSheet(f);
    await fireEvent.press(await screen.findByLabelText(`Agregar ${done.name}`));
    await settle();
    expect((await workoutOf(f, active.id)).exercises).toHaveLength(1);
    await fireEvent.press(screen.getByText('Deshacer'));
    await settle();
    expect((await workoutOf(f, active.id)).exercises).toHaveLength(0);
  });

  it('searches without accents or case', async () => {
    const f = fx();
    await f.repos.exercises.create({ name: 'Elevación lateral', muscleGroup: 'shoulders' });
    const active = await f.services.startFreeWorkout();
    routeParams.current = { workoutId: active.id };
    await renderSheet(f);
    await fireEvent.changeText(await screen.findByLabelText('Buscar ejercicio'), 'ELEVACION');
    expect(await screen.findByLabelText('Agregar Elevación lateral')).toBeTruthy();
    // There is no exact match, so creating stays on offer.
    expect(screen.getByLabelText('Crear «ELEVACION»')).toBeTruthy();
  });

  it('"Crear «X»" creates the exercise and adds it', async () => {
    const f = fx();
    const active = await f.services.startFreeWorkout();
    routeParams.current = { workoutId: active.id };
    await renderSheet(f);
    await fireEvent.changeText(await screen.findByLabelText('Buscar ejercicio'), 'Burpees locos');
    await fireEvent.press(await screen.findByLabelText('Crear «Burpees locos»'));
    await fireEvent.press(await screen.findByText('Tiempo'));
    await fireEvent.press(screen.getByText('Crear y agregar'));
    await settle();
    const created = (await f.repos.exercises.list()).find((e) => e.name === 'Burpees locos')!;
    expect(created.muscleGroup).toBe('full_body');
    expect(created.trackingType).toBe('time');
    const after = await workoutOf(f, active.id);
    expect(after.exercises.map((e) => e.exerciseId)).toEqual([created.id]);
    expect(screen.getByText('Burpees locos: 1 serie')).toBeTruthy();
  });

  it('"Varios" opens the picker for this workout', async () => {
    const f = fx();
    const active = await f.services.startFreeWorkout();
    routeParams.current = { workoutId: active.id, afterOrder: '0' };
    await renderSheet(f);
    await fireEvent.press(await screen.findByLabelText('Elegir varios ejercicios'));
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/elegir-ejercicio',
      params: { workoutId: active.id, afterOrder: '0' },
    });
  });

  it('an empty free workout can repeat a previous free workout', async () => {
    const f = fx();
    const done = await history(f, 'Press banca', 2);
    const active = await f.services.startFreeWorkout();
    routeParams.current = { workoutId: active.id };
    await renderSheet(f);
    expect(await screen.findByText('Repetir un entreno libre')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/^Repetir el entreno libre del/));
    await settle();
    const after = await workoutOf(f, active.id);
    expect(after.exercises.map((e) => e.exerciseId)).toEqual([done.id]);
    expect(after.exercises[0]!.sets).toHaveLength(2);
    expect(router.back).toHaveBeenCalled();
  });
});
