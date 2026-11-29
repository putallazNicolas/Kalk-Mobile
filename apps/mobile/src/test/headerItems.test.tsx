import { describe, expect, it, jest } from '@jest/globals';
import { createInMemoryRepositories, type Repositories } from '@gym/core';
import { act, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import RoutineScreen from '../app/rutina/[routineId]';
import DayScreen from '../app/rutina/dia/[dayId]';
import { DataProvider } from '../data/DataProvider';

import { routeParams, stackOptions } from './routerMock';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);

const METRICS = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};
/** Read through a function: TS would narrow `stackOptions.current` to undefined after resetting it. */
const headerRight = () => stackOptions.current?.headerRight;
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));

async function renderScreen(repos: Repositories, ui: ReactElement) {
  await render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <DataProvider repositories={repos}>{ui}</DataProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
  await settle();
}

async function dayWith(count: number) {
  const repos = createInMemoryRepositories();
  const routine = await repos.routines.create({ name: 'Mi rutina' });
  const day = await repos.routines.addDay(routine.id, { name: 'Día 1' });
  const exercises = (await repos.exercises.list()).slice(0, count);
  await repos.routines.addPlannedExercises(
    day.id,
    exercises.map((e) => ({ exerciseId: e.id })),
  );
  return { repos, routine, day, first: exercises[0]!.name };
}

/**
 * iOS 26 draws a glass bubble around any header item: a headerRight that renders an empty View is
 * an empty circular button (seen on the owner's iPhone in Armar día).
 */
describe('stack headers: no empty headerRight', () => {
  it('Armar día with nothing to group and nothing saved has no headerRight', async () => {
    const { repos, day, first } = await dayWith(1);
    routeParams.current = { dayId: day.id };
    stackOptions.current = undefined;
    await renderScreen(repos, <DayScreen />);
    await screen.findByText(first, { exact: false });
    expect(headerRight()).toBeUndefined();
  });

  it('Armar día with two ungrouped exercises shows "Agrupar" there', async () => {
    const { repos, day, first } = await dayWith(2);
    routeParams.current = { dayId: day.id };
    await renderScreen(repos, <DayScreen />);
    await screen.findByText(first, { exact: false });
    expect(headerRight()).toBeDefined();
    expect(screen.getByLabelText('Agrupar')).toBeTruthy();
  });

  it('Armar rutina before any save has no headerRight', async () => {
    const { repos, routine } = await dayWith(1);
    routeParams.current = { routineId: routine.id };
    stackOptions.current = undefined;
    await renderScreen(repos, <RoutineScreen />);
    await screen.findByText('Día 1', { exact: false });
    expect(headerRight()).toBeUndefined();
  });
});
