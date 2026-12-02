import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { createInMemoryRepositories, type Repositories } from '@gym/core';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import DayScreen from '../app/rutina/dia/[dayId]';
import GroupSheet from '../app/rutina/grupo/[groupId]';
import { UndoToastHost } from '../components/UndoToast';
import { DataProvider } from '../data/DataProvider';

import { routeParams } from './routerMock';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);

const METRICS = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));

async function setup(count: number) {
  const repos: Repositories = createInMemoryRepositories();
  const routine = await repos.routines.create({ name: 'Mi rutina' });
  const day = await repos.routines.addDay(routine.id, { name: 'Día 1' });
  const exercises = (await repos.exercises.list()).slice(0, count);
  const planned = await repos.routines.addPlannedExercises(
    day.id,
    exercises.map((e) => ({ exerciseId: e.id })),
  );
  routeParams.current = { dayId: day.id };
  const names = exercises.map((e) => e.name);
  return { repos, day, planned, names };
}

async function renderScreen(repos: Repositories, ui: React.ReactElement) {
  await render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <DataProvider repositories={repos}>
          {ui}
          <UndoToastHost />
        </DataProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
}

async function openSelectMode(names: string[]) {
  await screen.findByText(names[0]!, { exact: false });
  await fireEvent.press(screen.getByLabelText('Agrupar'));
}

describe('Groups in Armar día', () => {
  beforeEach(() => {
    routeParams.current = {};
  });

  it('select mode enables "Agrupar" at 2 and caps at 6', async () => {
    const { repos, planned, names } = await setup(7);
    await renderScreen(repos, <DayScreen />);
    await openSelectMode(names);
    const confirm = () => screen.getByLabelText('Agrupar (1)', { exact: false });
    expect(screen.getByLabelText('Agrupar (0)')).toBeDisabled();

    await fireEvent.press(screen.getByLabelText(new RegExp(`^Seleccionar ${names[0]}`)));
    expect(confirm()).toBeDisabled();
    await fireEvent.press(screen.getByLabelText(new RegExp(`^Seleccionar ${names[1]}`)));
    expect(screen.getByLabelText('Agrupar (2)')).toBeEnabled();

    for (let i = 2; i < 6; i += 1)
      await fireEvent.press(screen.getByLabelText(new RegExp(`^Seleccionar ${names[i]}`)));
    expect(screen.getByLabelText('Agrupar (6)')).toBeEnabled();
    expect(screen.getByText('Máximo 6 ejercicios por grupo')).toBeTruthy();
    expect(planned).toHaveLength(7);
    // The 7th row's checkbox is disabled.
    await fireEvent.press(screen.getByLabelText(new RegExp(`^Seleccionar ${names[6]}`)));
    expect(screen.getByLabelText('Agrupar (6)')).toBeTruthy();
  });

  it('confirming creates the group and shows SUPERSERIE A with A1 and A2', async () => {
    const { repos, day, names } = await setup(3);
    await renderScreen(repos, <DayScreen />);
    await openSelectMode(names);
    await fireEvent.press(screen.getByLabelText(new RegExp(`^Seleccionar ${names[0]}`)));
    await fireEvent.press(screen.getByLabelText(new RegExp(`^Seleccionar ${names[1]}`)));
    await fireEvent.press(screen.getByLabelText('Agrupar (2)'));
    await screen.findByText('Superserie A');
    expect(screen.getByText('A1')).toBeTruthy();
    expect(screen.getByText('A2')).toBeTruthy();
    expect(screen.getByText('1:00 · 3:00')).toBeTruthy();
    expect((await repos.routines.getDay(day.id))!.groups).toHaveLength(1);
  });

  it('↑ on the block moves both members', async () => {
    const { repos, day, planned, names } = await setup(3);
    await repos.routines.createPlannedGroup(day.id, [planned[1]!.id, planned[2]!.id]);
    await renderScreen(repos, <DayScreen />);
    await screen.findByText('Superserie A');
    await fireEvent.press(screen.getByLabelText('Subir Superserie A'));
    await settle();
    const order = (await repos.routines.getDay(day.id))!.exercises.map((e) => e.id);
    expect(order).toEqual([planned[1]!.id, planned[2]!.id, planned[0]!.id]);
    expect(names).toHaveLength(3);
  });

  it('inner ↓ swaps A1 and A2 within the group', async () => {
    const { repos, day, planned, names } = await setup(2);
    await repos.routines.createPlannedGroup(day.id, [planned[0]!.id, planned[1]!.id]);
    await renderScreen(repos, <DayScreen />);
    await screen.findByText('Superserie A');
    await fireEvent.press(screen.getByLabelText(`Bajar ${names[0]}`));
    await settle();
    const order = (await repos.routines.getDay(day.id))!.exercises.map((e) => e.id);
    expect(order).toEqual([planned[1]!.id, planned[0]!.id]);
  });

  it('GroupSheet changes both rests', async () => {
    const { repos, day, planned } = await setup(2);
    const group = await repos.routines.createPlannedGroup(day.id, [planned[0]!.id, planned[1]!.id]);
    routeParams.current = { dayId: day.id, groupId: group.id };
    await renderScreen(repos, <GroupSheet />);
    await screen.findByText(/^Entre ejercicios/);
    await fireEvent.press(screen.getByLabelText(/^Entre ejercicios.* 0:30$/));
    await fireEvent.press(screen.getByLabelText(/^Entre vueltas.* 2:00$/));
    await settle();
    const stored = (await repos.routines.getDay(day.id))!.groups[0]!;
    expect(stored.restBetweenExercisesSeconds).toBe(30);
    expect(stored.restBetweenRoundsSeconds).toBe(120);
  });

  it('Desagrupar from the sheet and Deshacer restores the group', async () => {
    const { repos, day, planned } = await setup(2);
    const group = await repos.routines.createPlannedGroup(day.id, [planned[0]!.id, planned[1]!.id]);
    routeParams.current = { dayId: day.id, groupId: group.id };
    await renderScreen(repos, <GroupSheet />);
    await screen.findByText(/^Entre ejercicios/);
    await fireEvent.press(screen.getByText('Desagrupar'));
    await settle();
    expect((await repos.routines.getDay(day.id))!.groups).toHaveLength(0);
    await fireEvent.press(await screen.findByText('Deshacer'));
    await settle();
    const restored = await repos.routines.getDay(day.id);
    expect(restored!.groups).toHaveLength(1);
    expect(restored!.exercises.every((e) => e.groupId === group.id)).toBe(true);
  });
});
