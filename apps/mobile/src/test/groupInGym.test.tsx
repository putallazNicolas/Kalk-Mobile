import { describe, expect, it, jest } from '@jest/globals';
import { createDomainServices, createInMemoryRepositories, type Repositories } from '@gym/core';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import GroupWithSheet from '../app/agrupar-con';
import SummaryScreen from '../app/resumen/[workoutId]';
import { ConfirmHost } from '../components/ConfirmDialog';
import { ActiveWorkout } from '../components/workout/ActiveWorkout';
import { DataProvider } from '../data/DataProvider';
import { panelScrollTarget } from '../lib/groupFlow';

import { routeParams, router } from './routerMock';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);
jest.mock('../lib/useNow', () => ({ useNow: () => Date.now() }));
jest.mock('../components/workout/RestTimerBar', () => ({ RestTimerBar: () => null }));

const METRICS = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};

function renderWith(repos: Repositories, ui: ReactElement) {
  return render(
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

/** A routine day with Press banca, Búlgaras and Remo (2 sets each), started as a workout. */
async function setup() {
  const repos = createInMemoryRepositories();
  const services = createDomainServices(repos);
  const names: Record<string, string> = {};
  const ids: string[] = [];
  for (const name of ['Press banca', 'Búlgaras', 'Remo']) {
    const ex = await repos.exercises.create({ name, muscleGroup: 'chest' });
    ids.push(ex.id);
    names[ex.id] = name;
  }
  const routine = await repos.routines.create({ name: 'Rutina' });
  const day = await repos.routines.addDay(routine.id, { name: 'Día A' });
  await repos.routines.addPlannedExercises(
    day.id,
    ids.map((exerciseId) => ({ exerciseId, plannedSets: [{ reps: '8' }, { reps: '8' }] })),
  );
  await repos.routines.setActive(routine.id);
  const workout = await services.startWorkoutFromDay(day.id);
  return { repos, services, workout, names, day };
}
type Ctx = Awaited<ReturnType<typeof setup>>;

async function openWorkout(ctx: Ctx) {
  const initial = (await ctx.repos.workouts.getById(ctx.workout.id))!;
  await renderWith(
    ctx.repos,
    <ActiveWorkout
      initial={initial}
      names={ctx.names}
      previous={{}}
      bests={{}}
      unit="kg"
      restTimerEnabled
      restNotifications="off"
    />,
  );
}

const groupsOf = async (ctx: Ctx) => (await ctx.repos.workouts.getById(ctx.workout.id))!.groups;

describe('GroupWithSheet', () => {
  it('"Agrupar con…" two exercises of a workout', async () => {
    const ctx = await setup();
    const [a] = ctx.workout.exercises;
    routeParams.current = { workoutId: ctx.workout.id, mode: 'new', exerciseId: a!.id };
    await renderWith(ctx.repos, <GroupWithSheet />);
    await fireEvent.press(await screen.findByLabelText('Búlgaras'));
    await fireEvent.press(screen.getByText('Agrupar (2)'));
    await waitFor(async () => expect(await groupsOf(ctx)).toHaveLength(1));
    expect(router.back).toHaveBeenCalled();
  });

  it('"Agregar al grupo" adds one more exercise', async () => {
    const ctx = await setup();
    const [a, b, c] = ctx.workout.exercises;
    const group = await ctx.repos.workouts.createWorkoutGroup(ctx.workout.id, [a!.id, b!.id]);
    routeParams.current = { workoutId: ctx.workout.id, mode: 'add', groupId: group.id };
    await renderWith(ctx.repos, <GroupWithSheet />);
    await fireEvent.press(await screen.findByLabelText('Remo'));
    await fireEvent.press(screen.getByText('Agregar (1)'));
    await waitFor(async () => {
      const after = (await ctx.repos.workouts.getById(ctx.workout.id))!;
      expect(after.exercises.filter((e) => e.groupId).map((e) => e.id)).toEqual([
        a!.id,
        b!.id,
        c!.id,
      ]);
    });
  });

  it('shows the GroupTable of a group and "Sacar del grupo" dissolves it at 1', async () => {
    const ctx = await setup();
    const [a, b, c] = ctx.workout.exercises;
    await ctx.repos.workouts.createWorkoutGroup(ctx.workout.id, [a!.id, b!.id, c!.id]);
    await openWorkout(ctx);
    expect(screen.getByText(/^CIRCUITO A · VUELTA\s1\sDE\s2/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Menú de CIRCUITO A'));
    await fireEvent.press(await screen.findByText('Sacar del grupo'));
    await fireEvent.press(await screen.findByText('A3 · Remo'));
    expect(await screen.findByText(/^SUPERSERIE A/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Menú de SUPERSERIE A'));
    await fireEvent.press(await screen.findByText('Sacar del grupo'));
    await fireEvent.press(await screen.findByText('A2 · Búlgaras'));
    await waitFor(() => expect(screen.queryByText(/SUPERSERIE|CIRCUITO/)).toBeNull());
    expect(await groupsOf(ctx)).toHaveLength(0);
  });

  it('changes the rests of the group', async () => {
    const ctx = await setup();
    const [a, b] = ctx.workout.exercises;
    const group = await ctx.repos.workouts.createWorkoutGroup(ctx.workout.id, [a!.id, b!.id]);
    routeParams.current = { workoutId: ctx.workout.id, mode: 'rests', groupId: group.id };
    await renderWith(ctx.repos, <GroupWithSheet />);
    await fireEvent.press(await screen.findByLabelText('Entre ejercicios 0:30'));
    await waitFor(async () =>
      expect((await groupsOf(ctx))[0]!.restBetweenExercisesSeconds).toBe(30),
    );
  });
});

describe('Resumen with a group made during the workout', () => {
  async function finished() {
    const ctx = await setup();
    const [a, b, c] = ctx.workout.exercises;
    await ctx.repos.workouts.createWorkoutGroup(ctx.workout.id, [a!.id, b!.id]);
    for (const e of [a!, b!, c!])
      for (const s of e.sets) await ctx.services.completeSet(s.id, { weightKg: 50, reps: 8 });
    await ctx.services.finishWorkout(ctx.workout.id);
    routeParams.current = { workoutId: ctx.workout.id };
    return ctx;
  }

  it('the card offers "+ Superserie: …" and "Actualizar" saves the group in the day', async () => {
    const ctx = await finished();
    await renderWith(ctx.repos, <SummaryScreen />);
    expect(await screen.findByText('Superserie: Press banca + Búlgaras, 1:00 · 3:00')).toBeTruthy();
    await fireEvent.press(screen.getByText('Actualizar Día A'));
    await waitFor(async () =>
      expect((await ctx.repos.routines.getDay(ctx.day.id))!.groups).toHaveLength(1),
    );
  });

  it('keeps the members together under "SUPERSERIE A · 2 VUELTAS" with their badges', async () => {
    const ctx = await finished();
    await renderWith(ctx.repos, <SummaryScreen />);
    expect(await screen.findByText('SUPERSERIE A · 2 VUELTAS')).toBeTruthy();
    expect(screen.getByText('A1')).toBeTruthy();
    expect(screen.getByText('A2')).toBeTruthy();
  });
});

describe('load panel above the rest bar', () => {
  it('asks for a scroll only when the panel is hidden under the bar', () => {
    // Viewport 600, bar covers 140: the panel must end above 460 of the viewport.
    const base = { viewportHeight: 600, clearance: 140 };
    expect(panelScrollTarget({ ...base, scrollY: 0, panelBottom: 400 })).toBeNull();
    expect(panelScrollTarget({ ...base, scrollY: 0, panelBottom: 560 })).toBe(100);
    expect(panelScrollTarget({ ...base, scrollY: 100, panelBottom: 560 })).toBeNull();
    expect(panelScrollTarget({ ...base, scrollY: 0, panelBottom: 560, clearance: 0 })).toBeNull();
  });
});
