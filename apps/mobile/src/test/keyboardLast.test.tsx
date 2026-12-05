import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { createDomainServices, createInMemoryRepositories, type Repositories } from '@gym/core';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Dimensions, Keyboard, ScrollView } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ActiveWorkout } from '../components/workout/ActiveWorkout';
import { DataProvider } from '../data/DataProvider';
import {
  KEYBOARD_BAR_HEIGHT,
  fieldScrollTarget,
  listBottomPadding,
  measureFocusedField,
} from '../lib/keyboardScroll';

import { space } from '../theme';

import { routeParams } from './routerMock';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);
jest.mock('../components/workout/RestTimerBar', () => {
  const { Text } = jest.requireActual('react-native') as typeof import('react-native');
  return { RestTimerBar: () => <Text>REST BAR</Text> };
});
jest.mock('../lib/useNow', () => ({ useNow: () => Date.now() }));
jest.mock('../lib/keyboardScroll', () => ({
  ...(jest.requireActual('../lib/keyboardScroll') as typeof import('../lib/keyboardScroll')),
  measureFocusedField: jest.fn(),
}));

const METRICS = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};
const WINDOW_H = 852;
const KEYBOARD_H = 291;
const BAR_TOP = WINDOW_H - KEYBOARD_H - KEYBOARD_BAR_HEIGHT;
const REST_CLEARANCE = 140;

const wait = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
const measure = jest.mocked(measureFocusedField);

beforeEach(() => {
  routeParams.current = {};
  jest.spyOn(Dimensions, 'get').mockReturnValue({
    width: 393,
    height: WINDOW_H,
    scale: 3,
    fontScale: 1,
  });
  measure.mockReset();
  handlers.clear();
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((event: string, h: Handler) => {
    const set = handlers.get(event) ?? new Set<Handler>();
    set.add(h);
    handlers.set(event, set);
    return { remove: () => set.delete(h) };
  }) as unknown as typeof Keyboard.addListener);
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('keyboard geometry', () => {
  it('bottom space: keyboard + our bar + rest bar; the old padding without keyboard', () => {
    expect(listBottomPadding({ keyboardHeight: 0, base: space.xxl, restClearance: 0 })).toBe(
      space.xxl,
    );
    expect(listBottomPadding({ keyboardHeight: 0, base: space.xxl, restClearance: 140 })).toBe(140);
    expect(listBottomPadding({ keyboardHeight: 291, base: space.xxl, restClearance: 0 })).toBe(
      291 + KEYBOARD_BAR_HEIGHT,
    );
    expect(listBottomPadding({ keyboardHeight: 291, base: space.xxl, restClearance: 140 })).toBe(
      291 + KEYBOARD_BAR_HEIGHT + 140,
    );
  });

  it('scrolls a field hidden behind the bar up to just above it, and one above the list down', () => {
    const base = { viewTop: 200, windowHeight: WINDOW_H, keyboardHeight: KEYBOARD_H, scrollY: 100 };
    // Hidden under the bar: its bottom is 40 below the bar top.
    expect(fieldScrollTarget({ ...base, fieldTop: BAR_TOP - 4, fieldBottom: BAR_TOP + 40 })).toBe(
      100 + 40 + 12,
    );
    // Visible: nothing to do.
    expect(fieldScrollTarget({ ...base, fieldTop: 300, fieldBottom: 344 })).toBeNull();
    // Above the list top.
    expect(fieldScrollTarget({ ...base, fieldTop: 150, fieldBottom: 194 })).toBe(100 - 62);
  });
});

async function open(exerciseCount: number, { withRest = false } = {}) {
  const repos: Repositories = createInMemoryRepositories();
  const services = createDomainServices(repos);
  const catalog = (await repos.exercises.list()).filter((e) => !/plancha/i.test(e.name));
  const free = await services.startFreeWorkout();
  const added = await services.addExercisesToWorkout(
    free.id,
    catalog.slice(0, exerciseCount).map((e) => e.id),
  );
  // Everything but the last exercise is done, so the last one is the open one.
  for (const ex of added.exercises.slice(0, -1))
    for (const s of ex.sets) await services.completeSet(s.id, { weightKg: 50, reps: 10 });
  // At least two sets in the last one, so completing the first leaves a pending one to edit.
  await repos.workouts.addSet(added.exercises.at(-1)!.id);
  await repos.workouts.addSet(added.exercises.at(-1)!.id);
  const initial = (await repos.workouts.getById(free.id))!;
  await render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <DataProvider repositories={repos}>
          <ActiveWorkout
            initial={initial}
            names={Object.fromEntries(catalog.map((e) => [e.id, e.name]))}
            previous={{}}
            bests={{}}
            unit="kg"
            restTimerEnabled
            restNotifications="off"
          />
        </DataProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
  await wait(0);
  if (withRest) {
    await fireEvent.changeText(screen.getByLabelText('Kg, serie 1'), '60');
    await fireEvent.changeText(screen.getByLabelText('Repeticiones, serie 1'), '10');
    await fireEvent.press(screen.getByLabelText('Completar serie 1'));
    await wait(30);
    expect(screen.getByText('REST BAR')).toBeTruthy();
  }
  const scroll = screen.getByTestId('active-scroll');
  const scrollTo = jest.mocked(ScrollView.prototype.scrollTo);
  const padding = () => {
    const style = scroll.props.contentContainerStyle as { paddingBottom?: number }[];
    return style.reduce((acc, s) => s.paddingBottom ?? acc, 0);
  };
  return { scrollTo, padding, scroll };
}

type Handler = (e: unknown) => void;
const handlers = new Map<string, Set<Handler>>();
/** `Keyboard` is a bare object under Jest: its listeners are recorded here to be fired by hand. */
function emit(event: string, payload: unknown) {
  return act(() => {
    handlers.get(event)?.forEach((h) => h(payload));
  });
}
const openKeyboard = () =>
  emit('keyboardWillChangeFrame', { endCoordinates: { height: KEYBOARD_H } });

describe.each([1, 2, 4])('Entrenando with %i exercise(s), keyboard on the last', (count) => {
  it.each([false, true])('rest bar %s: the field ends above our bar', async (withRest) => {
    const { scrollTo, padding } = await open(count, { withRest });
    const restClearance = withRest ? REST_CLEARANCE : 0;
    const serie = withRest ? 2 : 1;
    // The field sits where the keyboard bar is going to be: hidden.
    measure.mockImplementation((_view, cb) =>
      cb({ viewTop: 180, fieldTop: BAR_TOP + 10, fieldBottom: BAR_TOP + 54 }),
    );

    await fireEvent(screen.getByLabelText(`Kg, serie ${serie}`), 'focus');
    await openKeyboard();
    await wait(130);

    expect(padding()).toBe(KEYBOARD_H + KEYBOARD_BAR_HEIGHT + restClearance);
    expect(scrollTo).toHaveBeenCalled();
    const arg = scrollTo.mock.calls[0]![0] as { y: number; animated: boolean };
    // Scroll offset starts at 0: the field moves up by (its bottom - bar top + gap) = 54 + 12.
    expect(arg.y).toBe(66);

    await emit('keyboardWillHide', {});
    expect(padding()).toBe(Math.max(space.xxl, restClearance));
  });
});

describe('"Siguiente" into the next exercise', () => {
  it('keeps the field visible: the new focus is measured again', async () => {
    const { scrollTo } = await open(2);
    measure.mockImplementation((_view, cb) =>
      cb({ viewTop: 180, fieldTop: BAR_TOP + 30, fieldBottom: BAR_TOP + 74 }),
    );
    await fireEvent(screen.getByLabelText('Kg, serie 1'), 'focus');
    await openKeyboard();
    await wait(130);
    const first = scrollTo.mock.calls.length;
    expect(first).toBeGreaterThan(0);

    // Focus moves to another field (the keyboard stays up): it is measured and scrolled again.
    await fireEvent(screen.getByLabelText('Kg, serie 1'), 'blur');
    await fireEvent(screen.getByLabelText('Repeticiones, serie 1'), 'focus');
    await wait(130);
    expect(scrollTo.mock.calls.length).toBeGreaterThan(first);
  });
});
