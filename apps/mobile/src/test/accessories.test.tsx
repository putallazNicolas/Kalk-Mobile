import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import {
  createDomainServices,
  createInMemoryRepositories,
  type Accessory,
  type Repositories,
} from '@gym/core';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ActiveWorkout } from '../components/workout/ActiveWorkout';
import { DataProvider } from '../data/DataProvider';

import { router, routeParams } from './routerMock';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);
jest.mock('../components/workout/RestTimerBar', () => ({ RestTimerBar: () => null }));
jest.mock('../lib/useNow', () => ({ useNow: () => Date.now() }));

const METRICS = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};
const wait = (ms = 0) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

interface Options {
  /** "Accesorios por serie" when the workout starts. */
  enabled: boolean;
  /** Exercises of the day, by kind. */
  kinds: ('pull' | 'plank')[];
  grouped?: boolean;
}

/** A routine day started as a workout, with Straps and Magnesio ticked in Perfil. */
async function setup({ enabled, kinds, grouped = false }: Options) {
  const repos: Repositories = createInMemoryRepositories();
  const services = createDomainServices(repos);
  const catalog = await repos.exercises.list();
  const pulls = catalog.filter((e) => e.movementPattern === 'pull' && e.trackingType === 'reps');
  const plank = catalog.find((e) => e.name === 'Plancha')!;
  const all = await repos.accessories.list();
  const byKey = (key: string) => all.find((a) => a.seedKey === key)!;
  const straps = byKey('straps');
  const chalk = byKey('chalk');
  for (const a of [straps, chalk]) await repos.accessories.update(a.id, { isVisible: true });
  // A plank has no accessory by default: give it straps (a chosen list).
  await repos.accessories.setExerciseAccessories(plank.id, [straps.id]);
  await repos.settings.update({ accessoriesEnabled: enabled });

  let p = 0;
  const exercises = kinds.map((k) => (k === 'plank' ? plank : pulls[p++]!));
  const routine = await repos.routines.create({ name: 'Rutina' });
  const day = await repos.routines.addDay(routine.id, { name: 'Día A' });
  const planned = await repos.routines.addPlannedExercises(
    day.id,
    exercises.map((e) => ({
      exerciseId: e.id,
      plannedSets: Array.from({ length: 3 }, () =>
        e.trackingType === 'time' ? { reps: '', durationSeconds: 30 } : { reps: '8' },
      ),
    })),
  );
  if (grouped)
    await repos.routines.createPlannedGroup(
      day.id,
      planned.map((x) => x.id),
    );
  await repos.routines.setActive(routine.id);
  const workout = await services.startWorkoutFromDay(day.id);
  return { repos, services, workout, exercises, straps, chalk };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

async function open(ctx: Ctx) {
  const initial = (await ctx.repos.workouts.getById(ctx.workout.id))!;
  await render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <DataProvider repositories={ctx.repos}>
          <ActiveWorkout
            initial={initial}
            names={Object.fromEntries(ctx.exercises.map((e) => [e.id, e.name]))}
            previous={{}}
            bests={{}}
            unit="kg"
            restTimerEnabled={false}
            restNotifications="off"
            timed={Object.fromEntries(
              ctx.exercises
                .filter((e) => e.trackingType === 'time')
                .map((e) => [e.id, { usesLoad: false }]),
            )}
          />
        </DataProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
  await wait(10);
}

async function storedSets(ctx: Ctx, exercise = 0) {
  const w = (await ctx.repos.workouts.getById(ctx.workout.id))!;
  return w.exercises[exercise]!.sets;
}

const ids = (list: Accessory[]) => list.map((a) => a.id);
const chip = (name: string) =>
  within(screen.getByTestId('accessory-strip')).getByRole('switch', { name });

beforeEach(() => {
  routeParams.current = {};
  router.push.mockClear();
});

describe('accessories off', () => {
  it('renders nothing: no strip, no marks, no "Accesorios" in the ⋯', async () => {
    const ctx = await setup({ enabled: false, kinds: ['pull'] });
    await open(ctx);
    expect(screen.queryByTestId('accessory-strip')).toBeNull();
    expect(screen.queryAllByRole('switch')).toHaveLength(0);
    expect(screen.queryByText(/STRAPS|Straps/)).toBeNull();
    await fireEvent.press(screen.getByLabelText(`Menú de ${ctx.exercises[0]!.name}`));
    expect(screen.getByText('Reemplazar ejercicio')).toBeTruthy();
    expect(screen.queryByText('Accesorios')).toBeNull();
    // Nothing was written either.
    expect((await ctx.repos.workouts.getById(ctx.workout.id))!.accessoriesTracked).not.toBe(true);
  });
});

describe('accessories on', () => {
  it('starts tracking a workout begun with the switch off, once', async () => {
    const ctx = await setup({ enabled: false, kinds: ['pull'] });
    await ctx.repos.settings.update({ accessoriesEnabled: true });
    await open(ctx);
    expect((await ctx.repos.workouts.getById(ctx.workout.id))!.accessoriesTracked).toBe(true);
    // Never done before: every set starts with all its chips on.
    const sets = await storedSets(ctx);
    expect(sets.map((s) => s.accessoryIds)).toEqual(sets.map(() => ids([ctx.straps, ctx.chalk])));
    expect(chip('Straps').props.accessibilityState).toMatchObject({ checked: true });
  });

  it('shows the chips only in the focused set and marks the others', async () => {
    const ctx = await setup({ enabled: true, kinds: ['pull'] });
    await open(ctx);
    expect(screen.getAllByTestId('accessory-strip')).toHaveLength(1);
    // Sets 2 and 3 show what they use.
    expect(screen.getAllByText('Straps · Magnesio')).toHaveLength(2);
  });

  it('a chip turns the set and the pending ones after it; done sets stay', async () => {
    const ctx = await setup({ enabled: true, kinds: ['pull'] });
    await open(ctx);
    await fireEvent.press(chip('Straps'));
    await wait(10);
    let sets = await storedSets(ctx);
    expect(sets.map((s) => s.accessoryIds)).toEqual([
      [ctx.chalk.id],
      [ctx.chalk.id],
      [ctx.chalk.id],
    ]);
    expect(chip('Straps').props.accessibilityState).toMatchObject({ checked: false });

    // Set 1 done: the focus moves to set 2; turning straps back on leaves set 1 as it was.
    await fireEvent.changeText(screen.getByLabelText('Kg, serie 1'), '60');
    await fireEvent.press(screen.getByLabelText('Completar serie 1'));
    await wait(10);
    await fireEvent.press(chip('Straps'));
    await wait(10);
    sets = await storedSets(ctx);
    expect(sets[0]!.accessoryIds).toEqual([ctx.chalk.id]);
    expect(sets[1]!.accessoryIds).toEqual(ids([ctx.straps, ctx.chalk]));
    expect(sets[2]!.accessoryIds).toEqual(ids([ctx.straps, ctx.chalk]));
    // The done set shows its mark.
    expect(screen.getByLabelText('Con Magnesio')).toBeTruthy();
  });

  it('"+ Serie" copies the accessories of the set before', async () => {
    const ctx = await setup({ enabled: true, kinds: ['pull'] });
    await open(ctx);
    await fireEvent.press(chip('Magnesio'));
    await wait(10);
    await fireEvent.press(screen.getByLabelText('Agregar serie'));
    await wait(10);
    const sets = await storedSets(ctx);
    expect(sets).toHaveLength(4);
    expect(sets[3]!.accessoryIds).toEqual([ctx.straps.id]);
  });

  it('the timed set in focus shows the strip', async () => {
    const ctx = await setup({ enabled: true, kinds: ['plank'] });
    await open(ctx);
    expect(chip('Straps')).toBeTruthy();
    expect(screen.queryByText('Magnesio')).toBeNull();
  });

  it('the load panel of a group shows the strip of the step that is up', async () => {
    const ctx = await setup({ enabled: true, kinds: ['pull', 'pull'], grouped: true });
    await open(ctx);
    const panel = screen.getByTestId('group-panel');
    expect(within(panel).getByTestId('accessory-strip')).toBeTruthy();
    await fireEvent.press(chip('Straps'));
    await wait(10);
    // Each member carries its own: only the first one changed.
    expect((await storedSets(ctx, 0)).map((s) => s.accessoryIds)).toEqual([
      [ctx.chalk.id],
      [ctx.chalk.id],
      [ctx.chalk.id],
    ]);
    expect((await storedSets(ctx, 1))[0]!.accessoryIds).toEqual(ids([ctx.straps, ctx.chalk]));
  });

  it('"Accesorios" in the ⋯ saves the exercise chips, at most 3', async () => {
    const ctx = await setup({ enabled: true, kinds: ['pull'] });
    await open(ctx);
    await fireEvent.press(screen.getByLabelText(`Menú de ${ctx.exercises[0]!.name}`));
    await fireEvent.press(screen.getByText('Accesorios'));
    await wait(10);
    expect(screen.getByText('2 de 3')).toBeTruthy();
    expect(screen.getByText(/De entrada, por ser tracción: straps y magnesio\./)).toBeTruthy();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Magnesio' }));
    await wait(10);
    expect(screen.getByText('1 de 3')).toBeTruthy();
    const chosen = await ctx.services.getExerciseAccessories(ctx.exercises[0]!.id);
    expect(ids(chosen)).toEqual([ctx.straps.id]);
    // The strip follows.
    expect(within(screen.getByTestId('accessory-strip')).queryByText('Magnesio')).toBeNull();
  });
});
