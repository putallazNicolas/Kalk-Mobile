import { describe, expect, it, jest } from '@jest/globals';
import { createDomainServices, createInMemoryRepositories, type Repositories } from '@gym/core';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import HoyScreen from '../app/(tabs)/index';
import { DataProvider } from '../data/DataProvider';

import { freshWorkout, METRICS, mountWorkout, swipe, wait } from './swipeHintsHarness';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);
jest.mock('../components/workout/RestTimerBar', () => ({ RestTimerBar: () => null }));
jest.mock('../lib/useNow', () => ({ useNow: () => Date.now() }));

const SET_HINT = 'Deslizá una serie a la izquierda para quitarla';
const WORKOUT_HINT = 'Deslizá para eliminar';
const TEASE_WAIT_MS = 1300;

describe('swipe hint under the sets (Entrenando)', () => {
  it('shows while unseen, and the ✕ hides it for good, also after a remount', async () => {
    const { repos, workoutId } = await freshWorkout();
    const first = await mountWorkout(repos, workoutId);
    await wait(0);
    expect(screen.getByText(SET_HINT)).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Ocultar pista'));
    await wait(0);
    expect(screen.queryByText(SET_HINT)).toBeNull();
    expect((await repos.settings.get()).hintsSeen.swipeSet).toBe(true);

    await first.unmount();
    await mountWorkout(repos, workoutId);
    await wait(0);
    expect(screen.queryByText(SET_HINT)).toBeNull();
  });

  it('the first real swipe (revealing "Quitar") hides it for good', async () => {
    const { repos, workoutId, setIds } = await freshWorkout();
    const first = await mountWorkout(repos, workoutId);
    await wait(0);
    expect(screen.getByText(SET_HINT)).toBeTruthy();

    await swipe(`swipe-set-${setIds[1]}`, -70);
    expect(screen.queryByText(SET_HINT)).toBeNull();
    expect((await repos.settings.get()).hintsSeen.swipeSet).toBe(true);

    await first.unmount();
    await mountWorkout(repos, workoutId);
    await wait(0);
    expect(screen.queryByText(SET_HINT)).toBeNull();
  });

  it('a short drag that reveals nothing leaves it', async () => {
    const { repos, workoutId, setIds } = await freshWorkout();
    await mountWorkout(repos, workoutId);
    await wait(0);
    await swipe(`swipe-set-${setIds[1]}`, -25);
    expect(screen.getByText(SET_HINT)).toBeTruthy();
  });
});

describe('swipe tease', () => {
  it('is marked seen 1.2 s after entering, once', async () => {
    const { repos, workoutId } = await freshWorkout();
    const first = await mountWorkout(repos, workoutId);
    await wait(500);
    expect((await repos.settings.get()).hintsSeen.swipeTease).toBe(false);
    await wait(TEASE_WAIT_MS - 500);
    expect((await repos.settings.get()).hintsSeen.swipeTease).toBe(true);

    await first.unmount();
    await mountWorkout(repos, workoutId);
    await wait(TEASE_WAIT_MS);
    expect((await repos.settings.get()).hintsSeen.swipeTease).toBe(true);
  });
});

describe('swipe hint in Hoy', () => {
  async function finishedWorkout() {
    const repos = createInMemoryRepositories();
    const services = createDomainServices(repos);
    const catalog = await repos.exercises.list();
    const free = await services.startFreeWorkout();
    const added = await services.addExercisesToWorkout(free.id, [catalog[0]!.id]);
    await services.completeSet(added.exercises[0]!.sets[0]!.id, { weightKg: 20, reps: 10 });
    await services.finishWorkout(free.id);
    return { repos, id: free.id };
  }

  function mountHoy(repos: Repositories) {
    return render(
      <GestureHandlerRootView>
        <SafeAreaProvider initialMetrics={METRICS}>
          <DataProvider repositories={repos}>
            <HoyScreen />
          </DataProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>,
    );
  }

  it('shows next to the title, hides with the first swipe, stays hidden after a remount', async () => {
    const { repos, id } = await finishedWorkout();
    const first = await mountHoy(repos);
    await wait(50);
    expect(screen.getByText(WORKOUT_HINT)).toBeTruthy();

    await swipe(`swipe-workout-${id}`, -70);
    expect(screen.queryByText(WORKOUT_HINT)).toBeNull();
    expect((await repos.settings.get()).hintsSeen.swipeWorkout).toBe(true);

    await first.unmount();
    await mountHoy(repos);
    await wait(50);
    expect(screen.queryByText(WORKOUT_HINT)).toBeNull();
  });

  it('the ✕ hides it for good', async () => {
    const { repos } = await finishedWorkout();
    await mountHoy(repos);
    await fireEvent.press(await screen.findByLabelText('Ocultar pista'));
    await wait(0);
    expect(screen.queryByText(WORKOUT_HINT)).toBeNull();
    expect((await repos.settings.get()).hintsSeen.swipeWorkout).toBe(true);
  });
});
