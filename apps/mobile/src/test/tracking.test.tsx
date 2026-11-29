import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import {
  createDomainServices,
  createInMemoryRepositories,
  type DomainServices,
  type Repositories,
  type TrackingType,
} from '@gym/core';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState, type ReactElement } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import EditExerciseScreen from '../app/ejercicio/[exerciseId]/editar';
import EditPlannedExerciseSheet from '../app/rutina/ejercicio/[plannedId]';
import { ConfirmHost } from '../components/ConfirmDialog';
import { TrackingTypeControl } from '../components/TrackingTypeControl';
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

async function renderWith({ repos }: Fx, ui: ReactElement) {
  await render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <DataProvider repositories={repos}>
          {ui}
          <ConfirmHost />
        </DataProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
}

/** Presses "Guardar cambios" without awaiting the save: with history it waits on the dialog. */
const pressSave = () =>
  act(async () => {
    void fireEvent.press(screen.getByText('Guardar cambios'));
    await new Promise<void>((r) => setTimeout(r, 0));
  });

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));

function Harness() {
  const [value, setValue] = useState<{ trackingType: TrackingType; usesLoad: boolean }>({
    trackingType: 'reps',
    usesLoad: false,
  });
  return <TrackingTypeControl {...value} onChange={setValue} />;
}

describe('TrackingTypeControl', () => {
  it('shows "Suma peso" only with Tiempo', async () => {
    await render(
      <GestureHandlerRootView>
        <Harness />
      </GestureHandlerRootView>,
    );
    expect(screen.queryByLabelText('Suma peso')).toBeNull();
    await fireEvent.press(screen.getByText('Tiempo'));
    expect(screen.getByLabelText('Suma peso')).toBeTruthy();
    await fireEvent.press(screen.getByText('Repeticiones'));
    expect(screen.queryByLabelText('Suma peso')).toBeNull();
  });
});

describe('Editing the tracking type', () => {
  beforeEach(() => {
    router.dismissTo.mockClear();
  });

  async function custom(f: Fx, withHistory: boolean) {
    const exercise = await f.repos.exercises.create({
      name: 'Plancha casera',
      muscleGroup: 'core',
    });
    if (withHistory) {
      const free = await f.services.startFreeWorkout();
      const w = await f.services.addExercisesToWorkout(free.id, [exercise.id]);
      for (const set of w.exercises[0]!.sets)
        await f.services.completeSet(set.id, { weightKg: 0, reps: 10 });
      await f.services.finishWorkout(free.id);
    }
    routeParams.current = { exerciseId: exercise.id };
    await renderWith(f, <EditExerciseScreen />);
    await screen.findByLabelText('Cómo se registra');
    return exercise;
  }

  it('without history it saves freely, with no dialog', async () => {
    const f = fx();
    const exercise = await custom(f, false);
    await fireEvent.press(screen.getByText('Tiempo'));
    await fireEvent.press(screen.getByText('Guardar cambios'));
    await settle();
    expect(screen.queryByText('Cambiar a tiempo')).toBeNull();
    expect((await f.repos.exercises.getById(exercise.id))?.trackingType).toBe('time');
  });

  it('with history it asks first, and cancel keeps the type', async () => {
    const f = fx();
    const exercise = await custom(f, true);
    await fireEvent.press(screen.getByText('Tiempo'));
    await pressSave();
    expect(await screen.findByText('Cambiar a tiempo')).toBeTruthy();
    expect(screen.getByText(/guardó reps|guardaron reps/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Cancelar'));
    await settle();
    expect((await f.repos.exercises.getById(exercise.id))?.trackingType).toBe('reps');
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it('with history, confirming converts it', async () => {
    const f = fx();
    const exercise = await custom(f, true);
    await fireEvent.press(screen.getByText('Tiempo'));
    await pressSave();
    await fireEvent.press(await screen.findByText('Cambiar'));
    await settle();
    expect((await f.repos.exercises.getById(exercise.id))?.trackingType).toBe('time');
  });
});

describe('DurationPicker in the Armar día sheet', () => {
  async function setup() {
    const f = fx();
    const exercise = await f.repos.exercises.create({
      name: 'Plancha casera',
      muscleGroup: 'core',
      trackingType: 'time',
    });
    const routine = await f.repos.routines.create({ name: 'Rutina' });
    const day = await f.repos.routines.addDay(routine.id, { name: 'Día 1' });
    const [planned] = await f.repos.routines.addPlannedExercises(day.id, [
      { exerciseId: exercise.id },
    ]);
    routeParams.current = { plannedId: planned!.id, dayId: day.id };
    await renderWith(f, <EditPlannedExerciseSheet />);
    await screen.findByLabelText('Una serie más');
    const stored = async () =>
      (await f.repos.routines.getDay(day.id))!.exercises[0]!.plannedSets.map((s) => [
        s.reps,
        s.durationSeconds,
      ]);
    return { stored };
  }

  it('steps ±5 s, saves durationSeconds with empty reps, and clamps', async () => {
    const { stored } = await setup();
    const start = (await stored())[0]![1] as number;
    await fireEvent.press(screen.getByLabelText('Sumar 5 segundos'));
    await settle();
    expect((await stored())[0]).toEqual(['', start + 5]);
    await fireEvent.press(screen.getByText('0:20'));
    for (let i = 0; i < 3; i += 1)
      await fireEvent.press(screen.getByLabelText('Restar 5 segundos'));
    await settle();
    expect((await stored()).every((s) => s[0] === '' && s[1] === 5)).toBe(true);
    expect(screen.getByLabelText('Restar 5 segundos').props.accessibilityState.disabled).toBe(true);
  });

  it('presets set the target, and "Por serie" steps each set', async () => {
    const { stored } = await setup();
    await fireEvent.press(screen.getByText('1:30'));
    await settle();
    expect((await stored()).map((s) => s[1])).toEqual([90, 90, 90]);
    await fireEvent.press(screen.getByText('Por serie'));
    await fireEvent.press(screen.getByLabelText('Serie 2: sumar 5 segundos'));
    await settle();
    expect((await stored()).map((s) => s[1])).toEqual([90, 95, 90]);
  });
});
