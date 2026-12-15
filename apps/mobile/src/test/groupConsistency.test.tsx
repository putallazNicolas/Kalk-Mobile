import { describe, expect, it, jest } from '@jest/globals';
import {
  createDomainServices,
  createInMemoryRepositories,
  type Repositories,
  type WorkoutDetail,
} from '@gym/core';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ConfirmHost } from '../components/ConfirmDialog';
import { ActiveWorkout } from '../components/workout/ActiveWorkout';
import { DataProvider } from '../data/DataProvider';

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

const NAMES = [
  'Press banca',
  'Búlgaras',
  'Remo',
  'Curl con barra',
  'Elevaciones laterales',
  'Press francés con mancuerna a una mano',
];

async function setupFree(count: number) {
  const repos = createInMemoryRepositories();
  const services = createDomainServices(repos);
  const names: Record<string, string> = {};
  const ids: string[] = [];
  for (const name of NAMES.slice(0, count)) {
    const ex = await repos.exercises.create({ name, muscleGroup: 'chest' });
    ids.push(ex.id);
    names[ex.id] = name;
  }
  const started = await services.startFreeWorkout();
  const workout = await services.addExercisesToWorkout(started.id, ids);
  return { repos, services, workout, names };
}
type Ctx = Awaited<ReturnType<typeof setupFree>>;

function tree(repos: Repositories, ui: ReactElement) {
  return (
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <DataProvider repositories={repos}>
          {ui}
          <ConfirmHost />
        </DataProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
const active = (ctx: Ctx, initial: WorkoutDetail) => (
  <ActiveWorkout
    initial={initial}
    names={ctx.names}
    previous={{}}
    bests={{}}
    unit="kg"
    restTimerEnabled
    restNotifications="off"
  />
);
const fresh = async (ctx: Ctx) => (await ctx.repos.workouts.getById(ctx.workout.id))!;

/** Mounts the screen and returns what the screen does when it regains focus (reloads `initial`). */
async function open(ctx: Ctx) {
  const view = await render(tree(ctx.repos, active(ctx, await fresh(ctx))));
  return {
    refocus: async () => {
      await view.rerender(tree(ctx.repos, active(ctx, await fresh(ctx))));
    },
    unmount: () => view.unmount(),
  };
}

/** Names of the exercises drawn on their own (outside any group): their labels never speak of "vuelta". */
function loose(ctx: Ctx): string[] {
  return Object.values(ctx.names).filter(
    (n) =>
      screen.queryAllByLabelText(new RegExp(`^(Siguiente: )?${n}, (?!.*vuelta)`)).length > 0 ||
      screen.queryAllByLabelText(`Menú de ${n}`).length > 0,
  );
}
const heads = () => screen.queryAllByText(/^(SUPERSERIE|CIRCUITO) [A-Z]/);
const groupRows = () =>
  screen.queryAllByLabelText(
    /, \d+ vueltas?$|, vuelta \d+ de \d+$|^(SUPERSERIE|CIRCUITO) [A-Z] · /,
  );

/** The stored groups and the screen must say the same: one group of `size`, nobody loose. */
async function expectOneGroup(ctx: Ctx, size: number) {
  const stored = await fresh(ctx);
  expect(stored.groups).toHaveLength(1);
  const gid = stored.groups[0]!.id;
  expect(stored.exercises.filter((e) => e.groupId === gid)).toHaveLength(size);
  await waitFor(() => expect(groupRows().length).toBeGreaterThan(0));
  // Drawn on its own exactly the exercises the data says are ungrouped.
  const ungrouped = stored.exercises
    .filter((e) => e.groupId === undefined)
    .map((e) => ctx.names[e.exerciseId]!);
  await waitFor(() => expect(loose(ctx).sort()).toEqual(ungrouped.sort()));
  expect(heads().length + groupRows().length).toBeGreaterThan(0);
}

const doSets = async (ctx: Ctx, count: number) => {
  const w = await fresh(ctx);
  let n = 0;
  for (const e of w.exercises)
    for (const s of e.sets) {
      if (n++ >= count) return;
      await ctx.services.completeSet(s.id, { weightKg: 50, reps: 8 });
    }
};

describe('a group is drawn exactly as it is stored', () => {
  it('free workout, 3 exercises grouped at once', async () => {
    const ctx = await setupFree(3);
    const ids = ctx.workout.exercises.map((e) => e.id);
    await ctx.repos.workouts.createWorkoutGroup(ctx.workout.id, ids);
    await open(ctx);
    await expectOneGroup(ctx, 3);
  });

  it('free workout, 2 grouped and then the 3rd added to the group (screen already open)', async () => {
    const ctx = await setupFree(3);
    const [a, b, c] = ctx.workout.exercises.map((e) => e.id);
    const group = await ctx.repos.workouts.createWorkoutGroup(ctx.workout.id, [a!, b!]);
    const view = await open(ctx);
    await expectOneGroup(ctx, 2);
    await ctx.repos.workouts.addToWorkoutGroup(group.id, [c!]);
    await act(async () => view.refocus());
    await expectOneGroup(ctx, 3);
    expect(screen.queryAllByText(/^CIRCUITO A/).length).toBeGreaterThan(0);
  });

  it('keeps the group while sets are added and checked, and after closing and reopening', async () => {
    const ctx = await setupFree(3);
    const ids = ctx.workout.exercises.map((e) => e.id);
    await ctx.repos.workouts.createWorkoutGroup(ctx.workout.id, ids);
    await ctx.repos.workouts.addSet(ids[1]!);
    await ctx.repos.workouts.addSet(ids[1]!);
    const view = await open(ctx);
    await expectOneGroup(ctx, 3);
    await doSets(ctx, 2);
    await act(async () => view.refocus());
    await expectOneGroup(ctx, 3);
    view.unmount();
    await open(ctx);
    await expectOneGroup(ctx, 3);
  });

  it('keeps the group when every set is checked, through the screen, and after reopening', async () => {
    const ctx = await setupFree(3);
    const ids = ctx.workout.exercises.map((e) => e.id);
    await ctx.repos.workouts.createWorkoutGroup(ctx.workout.id, ids);
    const view = await open(ctx);
    const cells = async () => screen.queryAllByLabelText(/, vuelta \d+, (te toca|pendiente)$/);
    for (let guard = 0; guard < 12; guard++) {
      const pending = await cells();
      if (pending.length === 0) break;
      await fireEvent.press(pending[0]!);
      const complete = screen.queryAllByLabelText(/^Completar /);
      if (complete[0]) await fireEvent.press(complete[0]);
    }
    await doSets(ctx, 99);
    await act(async () => view.refocus());
    await expectOneGroup(ctx, 3);
    view.unmount();
    await open(ctx);
    await expectOneGroup(ctx, 3);
  });

  it('reordering the workout with the group moved as a block keeps it', async () => {
    const ctx = await setupFree(4);
    const [a, b, c, d] = ctx.workout.exercises.map((e) => e.id);
    await ctx.repos.workouts.createWorkoutGroup(ctx.workout.id, [b!, c!, d!]);
    const view = await open(ctx);
    await ctx.repos.workouts.reorderWorkoutExercises(ctx.workout.id, [b!, c!, d!, a!]);
    await act(async () => view.refocus());
    const stored = await fresh(ctx);
    expect(stored.groups).toHaveLength(1);
    expect(loose(ctx)).toEqual([NAMES[0]]);
    expect(groupRows().length).toBeGreaterThan(0);
  });

  it('takes one out of the group on the screen and puts it back from the sheet: the screen follows the data', async () => {
    const ctx = await setupFree(3);
    const [a, b, c] = ctx.workout.exercises.map((e) => e.id);
    const group = await ctx.repos.workouts.createWorkoutGroup(ctx.workout.id, [a!, b!, c!]);
    const view = await open(ctx);
    await expectOneGroup(ctx, 3);
    // «Sacar del grupo» from the table menu: the data and the screen both say 2 + 1 loose.
    await fireEvent.press(screen.getByLabelText('Menú de CIRCUITO A'));
    await fireEvent.press(await screen.findByText('Sacar del grupo'));
    await fireEvent.press(await screen.findByText('A3 · Remo'));
    await waitFor(async () => expect((await fresh(ctx)).exercises[2]!.groupId).toBeUndefined());
    await waitFor(() => expect(loose(ctx)).toEqual(['Remo']));
    // «Agregar al grupo» from the sheet writes the same group back (same ids as when the screen opened).
    await ctx.repos.workouts.addToWorkoutGroup(group.id, [c!]);
    await act(async () => view.refocus());
    await expectOneGroup(ctx, 3);
  });

  it('"Mover abajo" on an exercise next to a group moves it past the whole group and saves it', async () => {
    const ctx = await setupFree(4);
    const [a, b, c, d] = ctx.workout.exercises.map((e) => e.id);
    await ctx.repos.workouts.createWorkoutGroup(ctx.workout.id, [b!, c!, d!]);
    await open(ctx);
    await fireEvent.press(screen.getByLabelText('Menú de Press banca'));
    await fireEvent.press(await screen.findByLabelText('Mover abajo'));
    await waitFor(async () =>
      expect((await fresh(ctx)).exercises.map((e) => e.id)).toEqual([b, c, d, a]),
    );
    await expectOneGroup(ctx, 3);
  });

  it.each([2, 3, 4, 5, 6])('a routine workout with a group of %i', async (size) => {
    const repos = createInMemoryRepositories();
    const services = createDomainServices(repos);
    const names: Record<string, string> = {};
    const ids: string[] = [];
    for (const name of NAMES.slice(0, size)) {
      const ex = await repos.exercises.create({ name, muscleGroup: 'chest' });
      ids.push(ex.id);
      names[ex.id] = name;
    }
    const routine = await repos.routines.create({ name: 'R' });
    const day = await repos.routines.addDay(routine.id, { name: 'Día' });
    await repos.routines.addPlannedExercises(
      day.id,
      ids.map((exerciseId) => ({ exerciseId, plannedSets: [{ reps: '8' }, { reps: '8' }] })),
    );
    await repos.routines.setActive(routine.id);
    const workout = await services.startWorkoutFromDay(day.id);
    await repos.workouts.createWorkoutGroup(
      workout.id,
      workout.exercises.map((e) => e.id),
    );
    const ctx = { repos, services, workout, names } as Ctx;
    await open(ctx);
    await expectOneGroup(ctx, size);
  });

  it('removing a middle exercise leaves the other two grouped', async () => {
    const ctx = await setupFree(3);
    const [a, b, c] = ctx.workout.exercises.map((e) => e.id);
    await ctx.repos.workouts.createWorkoutGroup(ctx.workout.id, [a!, b!, c!]);
    const view = await open(ctx);
    await ctx.repos.workouts.removeWorkoutExercise(b!);
    await act(async () => view.refocus());
    await expectOneGroup(ctx, 2);
    expect(screen.queryAllByText(/^SUPERSERIE A/).length).toBeGreaterThan(0);
  });

  it('adding an exercise to a superset already started', async () => {
    const ctx = await setupFree(3);
    const [a, b, c] = ctx.workout.exercises.map((e) => e.id);
    const group = await ctx.repos.workouts.createWorkoutGroup(ctx.workout.id, [a!, b!]);
    await doSets(ctx, 2);
    const view = await open(ctx);
    await ctx.repos.workouts.addToWorkoutGroup(group.id, [c!]);
    await act(async () => view.refocus());
    await expectOneGroup(ctx, 3);
  });

  it('a group with checked and unchecked sets shows every member', async () => {
    const ctx = await setupFree(3);
    const ids = ctx.workout.exercises.map((e) => e.id);
    await ctx.repos.workouts.createWorkoutGroup(ctx.workout.id, ids);
    await doSets(ctx, 1);
    await open(ctx);
    await expectOneGroup(ctx, 3);
    for (const label of ['A1', 'A2', 'A3'])
      expect(screen.queryAllByLabelText(new RegExp(`^${label}`)).length).toBeGreaterThan(0);
  });
});
