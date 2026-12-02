import {
  createDomainServices,
  createInMemoryRepositories,
  type Repositories,
  type WorkoutDetail,
} from '@gym/core';
import { act, render } from '@testing-library/react-native';
import { GestureHandlerRootView, State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ActiveWorkout } from '../components/workout/ActiveWorkout';
import { DataProvider } from '../data/DataProvider';
import { needsWeight } from '../lib/weightRule';

export const METRICS = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};

export const wait = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

/** A pan on a swipe row (testID), from rest to `x` and released there. */
export async function swipe(testID: string, x: number) {
  await act(async () => {
    fireGestureHandler(getByGestureTestId(testID), [
      { state: State.BEGAN, translationX: 0, translationY: 0 },
      { state: State.ACTIVE, translationX: x / 2, translationY: 0 },
      { state: State.ACTIVE, translationX: x, translationY: 0 },
      { state: State.END, translationX: x, translationY: 0 },
    ]);
  });
  await wait(0);
}

/** A free workout with one exercise and 3 sets (mount it again with the same repos to remount). */
export async function freshWorkout() {
  const repos = createInMemoryRepositories();
  const services = createDomainServices(repos);
  const catalog = await repos.exercises.list();
  const flyes = catalog.find((e) => e.name === 'Aperturas con mancuernas')!;
  const free = await services.startFreeWorkout();
  const added = await services.addExercisesToWorkout(free.id, [flyes.id]);
  await repos.workouts.addSet(added.exercises[0]!.id);
  await repos.workouts.addSet(added.exercises[0]!.id);
  const initial = (await repos.workouts.getById(free.id))!;
  return { repos, workoutId: free.id, setIds: initial.exercises[0]!.sets.map((s) => s.id) };
}

export async function mountWorkout(repos: Repositories, workoutId: string) {
  const catalog = await repos.exercises.list();
  const initial = (await repos.workouts.getById(workoutId)) as WorkoutDetail;
  return render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <DataProvider repositories={repos}>
          <ActiveWorkout
            initial={initial}
            names={Object.fromEntries(catalog.map((e) => [e.id, e.name]))}
            previous={{}}
            bests={{}}
            unit="kg"
            restTimerEnabled={false}
            restNotifications="off"
            needsWeight={Object.fromEntries(catalog.map((e) => [e.id, needsWeight(e)]))}
            removalDelayMs={150}
          />
        </DataProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
}
