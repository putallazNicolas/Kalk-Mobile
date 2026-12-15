import { describe, expect, it, jest } from '@jest/globals';
import { createDomainServices, createInMemoryRepositories } from '@gym/core';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ActiveWorkout } from '../components/workout/ActiveWorkout';
import { DataProvider } from '../data/DataProvider';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);
jest.mock('../components/workout/RestTimerBar', () => {
  const { Text } = jest.requireActual('react-native') as typeof import('react-native');
  return { RestTimerBar: () => <Text>REST BAR</Text> };
});

const METRICS = {
  frame: { x: 0, y: 0, width: 360, height: 780 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};
const wait = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

/** A free workout with the plank (3 sets of 0:30), with or without a load. */
async function openPlank(usesLoad: boolean) {
  const repos = createInMemoryRepositories();
  const services = createDomainServices(repos);
  const plank = (await repos.exercises.list()).find((e) => e.name === 'Plancha')!;
  const free = await services.startFreeWorkout();
  const added = await services.addExercisesToWorkout(free.id, [plank.id]);
  const ex = added.exercises[0]!;
  await repos.workouts.addSet(ex.id);
  await repos.workouts.addSet(ex.id);
  const initial = (await repos.workouts.getById(free.id))!;
  await render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <DataProvider repositories={repos}>
          <ActiveWorkout
            initial={initial}
            names={{ [plank.id]: plank.name }}
            previous={{}}
            bests={{}}
            unit="kg"
            restTimerEnabled
            restNotifications="off"
            timed={{ [plank.id]: { usesLoad } }}
          />
        </DataProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
  const stored = async () => (await repos.workouts.getById(free.id))!.exercises[0]!.sets;
  return { repos, stored };
}

describe('timed set: direct ✓ next to «Empezar»', () => {
  it('completes with the planned time, persists it and starts the rest', async () => {
    const { stored } = await openPlank(false);
    // Both buttons are there, side by side.
    expect(screen.getByLabelText('Empezar serie 1')).toBeTruthy();
    expect(screen.queryByText('REST BAR')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Completar serie 1'));
    await wait(0);
    const first = (await stored())[0]!;
    expect(first.completed).toBe(true);
    expect(first.durationSeconds).toBe(30);
    expect(first.completedAt).toBeDefined();
    expect(first.weightKg).toBeUndefined();
    expect(screen.getByText('REST BAR')).toBeTruthy();
    expect(screen.getByLabelText('Serie 1 completada')).toBeTruthy();
    // The other sets are untouched.
    expect((await stored())[1]!.completed).toBe(false);
  });

  it('leaves the time editable afterwards, and unchecking returns the set to pending', async () => {
    const { stored } = await openPlank(false);
    await fireEvent.press(screen.getByLabelText('Completar serie 1'));
    await wait(0);

    await fireEvent.press(screen.getByLabelText(/^Tiempo, serie 1, 0:30/));
    const input = screen.getByLabelText('Tiempo, serie 1');
    await fireEvent.changeText(input, '45');
    await fireEvent(input, 'blur');
    await wait(0);
    expect((await stored())[0]).toMatchObject({ completed: true, durationSeconds: 45 });

    await fireEvent.press(screen.getByLabelText('Serie 1 completada'));
    await wait(0);
    expect((await stored())[0]!.completed).toBe(false);
    expect(screen.getByLabelText('Completar serie 1')).toBeTruthy();
    expect(screen.getByLabelText('Empezar serie 1')).toBeTruthy();
  });

  it('with a load it needs the kg: without it the set stays pending, with it both are stored', async () => {
    const { stored } = await openPlank(true);
    await fireEvent.press(screen.getByLabelText('Completar serie 1'));
    await wait(0);
    expect((await stored())[0]!.completed).toBe(false);
    expect(screen.queryByText('REST BAR')).toBeNull();

    await fireEvent.changeText(screen.getByLabelText('Kg, serie 1'), '10');
    await fireEvent.press(screen.getByLabelText('Completar serie 1'));
    await wait(0);
    expect((await stored())[0]).toMatchObject({
      completed: true,
      weightKg: 10,
      durationSeconds: 30,
    });
    expect(screen.getByText('REST BAR')).toBeTruthy();
  });
});
