import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { createDomainServices, createInMemoryRepositories, type Repositories } from '@gym/core';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ProgresoScreen from '../app/(tabs)/progreso';
import SummaryScreen from '../app/resumen/[workoutId]';
import { ConfirmHost } from '../components/ConfirmDialog';
import { UndoToastHost } from '../components/UndoToast';
import { ActiveWorkout } from '../components/workout/ActiveWorkout';
import { DataProvider } from '../data/DataProvider';
import { targetNotificationText } from '../lib/restNotificationText';
import { analyzeTimeSessions } from '../lib/progress';
import { secondsFromDigits, timeDigits } from '../lib/timeFormat';

import { numericFieldsWithReturnKey } from './keyboardCheck';
import { routeParams } from './routerMock';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);
jest.mock('../components/workout/RestTimerBar', () => {
  const { Text } = jest.requireActual('react-native') as typeof import('react-native');
  return { RestTimerBar: () => <Text>REST BAR</Text> };
});

const METRICS = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};

const wait = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
const settle = () => wait(0);

/** A controllable wall clock: the stopwatch reads `Date.now()`, never counts ticks. */
let clock = 0;
beforeEach(() => {
  // Three days ago in real time, so screens that look at the last weeks (Progreso) still see it.
  clock = new Date().getTime() - 3 * 86_400_000;
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
  routeParams.current = {};
});
afterEach(() => {
  jest.restoreAllMocks();
});

function renderWith(repos: Repositories, ui: ReactElement) {
  return render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <DataProvider repositories={repos}>
          {ui}
          <ConfirmHost />
          <UndoToastHost />
        </DataProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
}

async function setup() {
  const repos = createInMemoryRepositories();
  // The services read the same controllable clock: with the real one, two workouts started in the
  // same millisecond do not count as one after the other (no record, a flaky test).
  const services = createDomainServices(repos, { now: () => new Date(clock) });
  const catalog = await repos.exercises.list();
  const plank = catalog.find((e) => e.name === 'Plancha')!;
  return { repos, services, plank, catalog };
}

/** A free workout with the plank (3 sets of 0:30) open in Entrenando. */
async function openPlank() {
  const { repos, services, plank, catalog } = await setup();
  const free = await services.startFreeWorkout();
  const added = await services.addExercisesToWorkout(free.id, [plank.id]);
  const ex = added.exercises[0]!;
  await repos.workouts.addSet(ex.id);
  await repos.workouts.addSet(ex.id);
  const initial = (await repos.workouts.getById(free.id))!;
  await renderWith(
    repos,
    <ActiveWorkout
      initial={initial}
      names={Object.fromEntries(catalog.map((e) => [e.id, e.name]))}
      previous={{}}
      bests={{}}
      unit="kg"
      restTimerEnabled
      restNotifications="off"
      timed={{ [plank.id]: { usesLoad: false } }}
    />,
  );
  const stored = async () => (await repos.workouts.getById(free.id))!.exercises[0]!.sets;
  return { repos, stored };
}

describe('TimeInput shaping', () => {
  it('fills the digits from the right: 5 → 0:05, 52 → 0:52, 130 → 1:30, max 59:59', () => {
    expect(secondsFromDigits(timeDigits('5'))).toBe(5);
    expect(secondsFromDigits(timeDigits('52'))).toBe(52);
    expect(secondsFromDigits(timeDigits('130'))).toBe(90);
    expect(secondsFromDigits(timeDigits('9999'))).toBe(59 * 60 + 59);
    expect(secondsFromDigits(timeDigits(''))).toBeNull();
    expect(secondsFromDigits(timeDigits('0'))).toBeNull();
  });

  it('shows the shaped time while typing and saves it when the field closes', async () => {
    const { stored } = await openPlank();
    await fireEvent.press(screen.getByLabelText(/^Tiempo, serie 1/));
    const input = () => screen.getByLabelText('Tiempo, serie 1');
    // No iOS "Next" over our bar on the time keyboard either.
    expect(numericFieldsWithReturnKey()).toEqual([]);
    await fireEvent.changeText(input(), '5');
    expect(input().props.value).toBe('0:05');
    await fireEvent.changeText(input(), '0:052');
    expect(input().props.value).toBe('0:52');
    await fireEvent.changeText(input(), '130');
    expect(input().props.value).toBe('1:30');
    await fireEvent(input(), 'blur');
    await settle();
    const first = (await stored())[0]!;
    expect(first.completed).toBe(true);
    expect(first.durationSeconds).toBe(90);
  });

  it('goes back to the previous value when nothing is typed', async () => {
    const { stored } = await openPlank();
    await fireEvent.press(screen.getByLabelText(/^Tiempo, serie 1/));
    await fireEvent(screen.getByLabelText('Tiempo, serie 1'), 'blur');
    await settle();
    expect((await stored())[0]!.completed).toBe(false);
    expect(screen.getByLabelText(/^Tiempo, serie 1, 0:30/)).toBeTruthy();
  });
});

describe('target notification', () => {
  it('names the exercise and the target in both languages', () => {
    expect(targetNotificationText('Plancha', 45, 'es').title).toBe(
      'Objetivo cumplido · Plancha 0:45',
    );
    expect(targetNotificationText('Plank', 45, 'en').title).toBe('Target reached · Plank 0:45');
  });
});

describe('set stopwatch', () => {
  it('reads the clock from the start stamp and turns green at the target', async () => {
    await openPlank();
    await fireEvent.press(screen.getByLabelText('Empezar serie 1'));
    await wait(300);
    expect(screen.getByLabelText('Cronómetro, 0:00')).toBeTruthy();
    expect(screen.getByText('En serie · objetivo 0:30')).toBeTruthy();
    // 45 s pass (the app could have been in the background): the next read shows them.
    clock += 45_000;
    await wait(300);
    expect(screen.getByLabelText('Cronómetro, 0:45')).toBeTruthy();
    expect(screen.getByText('0:45')).toBeTruthy();
    expect(screen.getByText('Objetivo cumplido')).toBeTruthy();
  });

  it('"Listo" completes the set with the elapsed seconds and starts the rest', async () => {
    const { stored } = await openPlank();
    await fireEvent.press(screen.getByLabelText('Empezar serie 1'));
    expect(screen.queryByText('REST BAR')).toBeNull();
    clock += 45_000;
    await fireEvent.press(screen.getByLabelText('Listo, serie 1'));
    await settle();
    const first = (await stored())[0]!;
    expect(first.completed).toBe(true);
    expect(first.durationSeconds).toBe(45);
    expect(screen.getByText('REST BAR')).toBeTruthy();
  });

  it('starting the stopwatch closes the rest, and the other sets wait', async () => {
    await openPlank();
    await fireEvent.press(screen.getByLabelText('Empezar serie 1'));
    clock += 30_000;
    await fireEvent.press(screen.getByLabelText('Listo, serie 1'));
    await settle();
    expect(screen.getByText('REST BAR')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Empezar serie 2'));
    await settle();
    expect(screen.queryByText('REST BAR')).toBeNull();
    // Only one clock at a time: a second start does nothing.
    await fireEvent.press(screen.getByLabelText('Empezar serie 3'));
    await settle();
    expect(screen.getByLabelText('Listo, serie 2')).toBeTruthy();
    expect(screen.queryByLabelText('Listo, serie 3')).toBeNull();
  });
});

/** Two finished plank sessions: 0:50, then 0:52 (a time record). */
async function plankHistory() {
  const { repos, services, plank } = await setup();
  const ids: string[] = [];
  for (const seconds of [50, 52]) {
    const w = await services.startFreeWorkout();
    const withEx = await services.addExercisesToWorkout(w.id, [plank.id]);
    const set = withEx.exercises[0]!.sets[0]!;
    await services.completeSet(set.id, { durationSeconds: seconds });
    await services.finishWorkout(w.id);
    ids.push(w.id);
    clock += 86_400_000;
  }
  return { repos, ids };
}

describe('Resumen and Progreso', () => {
  it('Resumen shows the timed total and the time record', async () => {
    const { repos, ids } = await plankHistory();
    routeParams.current = { workoutId: ids[1]! };
    await renderWith(repos, <SummaryScreen />);
    await settle();
    await wait(50);
    expect(await screen.findByText('En series por tiempo')).toBeTruthy();
    expect(screen.getAllByText('0:52').length).toBeGreaterThan(0);
    expect(await screen.findByText('· antes 0:50')).toBeTruthy();
    expect(screen.getByText('Tiempo')).toBeTruthy();
  });

  it('Progreso shows the best time and no e1RM for a timed exercise', async () => {
    const { repos } = await plankHistory();
    await renderWith(repos, <ProgresoScreen />);
    await settle();
    await wait(50);
    expect((await screen.findAllByText('MEJOR TIEMPO')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('0:52').length).toBeGreaterThan(0);
    expect(screen.getByText(/ANTES 0:50/)).toBeTruthy();
    expect(screen.queryByText('E1RM')).toBeNull();
  });
});

describe('time records with load (G2-3a)', () => {
  const point = (id: string, weightKg: number, durationSeconds: number) =>
    ({
      workoutId: id,
      date: '2026-11-01T10:00:00.000Z',
      bestWeightKg: 0,
      bestE1rmKg: 0,
      volumeKg: 0,
      bestTimeSet: { durationSeconds, weightKg },
      sets: [],
    }) as never;

  it('more time with the same weight is a record', () => {
    const [, second] = analyzeTimeSessions([point('a', 10, 40), point('b', 10, 45)]);
    expect(second!.pr).toBe(true);
  });

  it('more time with less weight than a heavier, longer set is not', () => {
    const [, second] = analyzeTimeSessions([point('a', 10, 50), point('b', 8, 45)]);
    expect(second!.pr).toBe(false);
  });
});
