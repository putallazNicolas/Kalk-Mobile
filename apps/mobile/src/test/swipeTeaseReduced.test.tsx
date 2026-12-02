import { describe, expect, it, jest } from '@jest/globals';
import { screen } from '@testing-library/react-native';

import { freshWorkout, mountWorkout, wait } from './swipeHintsHarness';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);
jest.mock('../components/workout/RestTimerBar', () => ({ RestTimerBar: () => null }));
jest.mock('../lib/useNow', () => ({ useNow: () => Date.now() }));
jest.mock(
  'react-native-reanimated',
  () =>
    new Proxy(jest.requireActual('react-native-reanimated') as Record<string, unknown>, {
      get: (target, key) => (key === 'useReducedMotion' ? () => true : target[key as string]),
    }),
);
// Records every `tease` flag the rows receive.
const teases: boolean[] = [];
jest.mock('../components/SwipeToDelete', () => {
  const actual = jest.requireActual(
    '../components/SwipeToDelete',
  ) as typeof import('../components/SwipeToDelete');
  return {
    ...actual,
    SwipeToDelete: (props: Parameters<typeof actual.SwipeToDelete>[0]) => {
      teases.push(props.tease === true);
      return actual.SwipeToDelete(props);
    },
  };
});

describe('swipe tease with Reduce Motion', () => {
  it('never moves a row, only the hint text shows, and the tease still counts as seen', async () => {
    const { repos, workoutId } = await freshWorkout();
    await mountWorkout(repos, workoutId);
    await wait(1400);
    expect(teases.length).toBeGreaterThan(0);
    expect(teases).not.toContain(true);
    expect(screen.getByText('Deslizá una serie a la izquierda para quitarla')).toBeTruthy();
    expect((await repos.settings.get()).hintsSeen.swipeTease).toBe(true);
  });
});
