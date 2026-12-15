import { describe, expect, it, jest } from '@jest/globals';
import {
  createDomainServices,
  createInMemoryRepositories,
  type Repositories,
  type WorkoutDetail,
} from '@gym/core';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ConfirmHost } from '../components/ConfirmDialog';
import { ActiveWorkout } from '../components/workout/ActiveWorkout';
import { DataProvider } from '../data/DataProvider';
import { groupShortName, restLabel, restPlanAfter } from '../lib/groupFlow';
import { restNotificationText } from '../lib/restNotificationText';

import { numericFieldsWithReturnKey } from './keyboardCheck';
import { expectNoBareSets } from './noBareSets';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);
jest.mock('../lib/useNow', () => ({ useNow: () => Date.now() }));
// The real bar animates an SVG ring; here it only shows what it was given.
jest.mock('../components/workout/RestTimerBar', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    RestTimerBar: (p: { reason?: string; totalSeconds: number; sigue?: string }) => (
      <Text testID="rest">{`${p.reason}|${p.totalSeconds}|${p.sigue ?? ''}`}</Text>
    ),
  };
});

const METRICS = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};
const wait = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

interface Member {
  name: string;
  sets: number;
  reps?: string;
  timed?: boolean;
}

/** A routine day with a group of `members`, started as a workout. */
async function setup(members: Member[]) {
  const repos: Repositories = createInMemoryRepositories();
  const services = createDomainServices(repos);
  const plank = (await repos.exercises.list()).find((e) => e.name === 'Plancha')!;
  const ids: string[] = [];
  const names: Record<string, string> = {};
  const timed: Record<string, { usesLoad: boolean }> = {};
  for (const m of members) {
    if (m.timed) {
      ids.push(plank.id);
      names[plank.id] = plank.name;
      timed[plank.id] = { usesLoad: false };
    } else {
      const ex = await repos.exercises.create({ name: m.name, muscleGroup: 'chest' });
      ids.push(ex.id);
      names[ex.id] = m.name;
    }
  }
  const routine = await repos.routines.create({ name: 'Rutina' });
  const day = await repos.routines.addDay(routine.id, { name: 'Día A' });
  const planned = await repos.routines.addPlannedExercises(
    day.id,
    members.map((m, i) => ({
      exerciseId: ids[i]!,
      plannedSets: Array.from({ length: m.sets }, () =>
        m.timed ? { reps: '', durationSeconds: 30 } : { reps: m.reps ?? '8' },
      ),
    })),
  );
  await repos.routines.createPlannedGroup(
    day.id,
    planned.map((p) => p.id),
  );
  await repos.routines.setActive(routine.id);
  const workout = await services.startWorkoutFromDay(day.id);
  return { repos, services, workout, names, timed };
}

async function open(ctx: Awaited<ReturnType<typeof setup>>, initial?: WorkoutDetail) {
  await render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <DataProvider repositories={ctx.repos}>
          <ActiveWorkout
            initial={initial ?? ctx.workout}
            names={ctx.names}
            previous={{}}
            bests={{}}
            unit="kg"
            restTimerEnabled
            restNotifications="off"
            timed={ctx.timed}
          />
          <ConfirmHost />
        </DataProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
}

const check = (label: string, round: number) =>
  screen.getByLabelText(`Completar ${label}, vuelta ${round}`);

describe('group in Entrenando', () => {
  it('follows the execution order, rests by reason and ends in a GroupDoneRow', async () => {
    const ctx = await setup([
      { name: 'Press banca', sets: 3, reps: '8' },
      { name: 'Sentadilla búlgara', sets: 3, reps: '10' },
    ]);
    await open(ctx);
    expect(screen.getByText(/^SUPERSERIE A · VUELTA\s1\sDE\s3$/)).toBeTruthy();
    expect(screen.getByText('Press banca + Sentadilla búlgara')).toBeTruthy();
    expect(screen.getByText('1:00 · 3:00')).toBeTruthy();
    expect(screen.queryByTestId('rest')).toBeNull();
    // The load panel's kg and reps: no iOS "Next" over our bar.
    expect(numericFieldsWithReturnKey()).toEqual([]);

    const expected: [string, number, string][] = [
      ['A1', 1, 'exercise|60|A2 · Sentadilla búlgara'],
      ['A2', 1, 'round|180|A1 · Press banca'],
      ['A1', 2, 'exercise|60|A2 · Sentadilla búlgara'],
      ['A2', 2, 'round|180|A1 · Press banca'],
      ['A1', 3, 'exercise|60|A2 · Sentadilla búlgara'],
      ['A2', 3, 'round|180|'],
    ];
    for (const [label, round, rest] of expected) {
      // Typed values (80 × 8 and 20 × 10) end up in the done row.
      const first = label === 'A1';
      await fireEvent.changeText(
        screen.getByLabelText(`Kg, ${label}, vuelta ${round}`),
        first ? '80' : '20',
      );
      await fireEvent.changeText(
        screen.getByLabelText(`Repeticiones, ${label}, vuelta ${round}`),
        first ? '8' : '10',
      );
      await fireEvent.press(check(label, round));
      await wait(0);
      expect(screen.getByTestId('rest').props.children).toBe(rest);
    }
    await wait(450);
    expect(screen.getByText('SUPERSERIE A · 3 VUELTAS')).toBeTruthy();
    expect(screen.getByText('Press banca 80 kg × 8 · Sentadilla búlgara 20 kg × 10')).toBeTruthy();

    // Tapping the row reopens the table.
    expectNoBareSets();
    await fireEvent.press(screen.getByLabelText(/^SUPERSERIE A · 3 VUELTAS/));
    expect(screen.getByText(/^SUPERSERIE A · VUELTA\s3\sDE\s3$/)).toBeTruthy();
    expectNoBareSets();
  });

  it('opens a done cell in the panel to correct it', async () => {
    const ctx = await setup([
      { name: 'Press banca', sets: 2 },
      { name: 'Remo', sets: 2 },
    ]);
    await open(ctx);
    await fireEvent.press(check('A1', 1));
    await wait(0);
    await fireEvent.press(screen.getByLabelText(/^A1, vuelta 1, hecha/));
    expect(screen.getByText(/CORRIGIENDO · A1 · Press banca · V1/)).toBeTruthy();
  });

  it('a timed member of a superset completes with ✓ at its planned time and rests', async () => {
    const ctx = await setup([
      { name: 'Press banca', sets: 2 },
      { name: 'Plancha', sets: 2, timed: true },
    ]);
    await open(ctx);
    await fireEvent.press(check('A1', 1));
    await wait(0);
    // A2 is up: the time row offers ▶ and ✓ side by side.
    expect(screen.getByLabelText('Empezar serie 1')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Completar serie 1'));
    await wait(0);
    expect(screen.getByLabelText('A2, vuelta 1, hecha, 0:30')).toBeTruthy();
    expect(screen.getByTestId('rest').props.children).toMatch(/^round\|/);
    const stored = (await ctx.repos.workouts.getById(ctx.workout.id))!.exercises[1]!.sets[0]!;
    expect(stored).toMatchObject({ completed: true, durationSeconds: 30 });
  });

  it('skips a member with fewer sets in the late rounds of an uneven circuit', async () => {
    const ctx = await setup([
      { name: 'Press banca', sets: 3 },
      { name: 'Remo', sets: 3 },
      { name: 'Curl', sets: 2 },
      { name: 'Fondos', sets: 3 },
    ]);
    await open(ctx);
    expect(screen.getByText(/^CIRCUITO A · VUELTA\s1\sDE\s3$/)).toBeTruthy();
    const w = ctx.workout;
    const ids = w.exercises.map((e) => e.sets.map((s) => s.id));
    const [a1, a2, a3, a4] = ids as [string[], string[], string[], string[]];
    const done = (list: string[]) =>
      ({
        ...w,
        exercises: w.exercises.map((e) => ({
          ...e,
          sets: e.sets.map((s) => ({ ...s, completed: list.includes(s.id) })),
        })),
      }) as WorkoutDetail;
    // Round 3 has no A3: after A2 comes A4, and A4 closes the round.
    const beforeA2 = done([
      a1[0]!,
      a2[0]!,
      a3[0]!,
      a4[0]!,
      a1[1]!,
      a2[1]!,
      a3[1]!,
      a4[1]!,
      a1[2]!,
      a2[2]!,
    ]);
    const plan = restPlanAfter(beforeA2, a2[2]!, ctx.names);
    expect(plan?.reason).toBe('exercise');
    expect(plan?.sigue).toBe('A4 · Fondos');
    const all = done([...a1, ...a2, ...a3, ...a4]);
    expect(restPlanAfter(all, a4[2]!, ctx.names)?.reason).toBe('round');
    // Only the two cells of A3 exist.
    expect(screen.getAllByLabelText(/^A3, vuelta/)).toHaveLength(2);
  });

  it('shows the time of a timed member as m:ss', async () => {
    const ctx = await setup([
      { name: 'Press banca', sets: 2 },
      { name: 'Plancha', sets: 2, timed: true },
    ]);
    const plankSet = ctx.workout.exercises[1]!.sets[0]!;
    await ctx.services.completeSet(plankSet.id, { durationSeconds: 45 });
    await open(ctx, (await ctx.repos.workouts.getById(ctx.workout.id))!);
    expect(screen.getByLabelText('A2, vuelta 1, hecha, 0:45')).toBeTruthy();
  });

  it('leaves an ungrouped workout as it was: set rests and no second line', async () => {
    const repos = createInMemoryRepositories();
    const services = createDomainServices(repos);
    const catalog = await repos.exercises.list();
    const free = await services.startFreeWorkout();
    const added = await services.addExercisesToWorkout(free.id, [catalog[0]!.id]);
    expect(added.groups).toHaveLength(0);
    await render(
      <GestureHandlerRootView>
        <SafeAreaProvider initialMetrics={METRICS}>
          <DataProvider repositories={repos}>
            <ActiveWorkout
              initial={(await repos.workouts.getById(free.id))!}
              names={{ [catalog[0]!.id]: catalog[0]!.name }}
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
    expect(screen.queryByText(/SUPERSERIE|CIRCUITO/)).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Repeticiones, serie 1'), '8');
    await fireEvent.press(screen.getByLabelText('Completar serie 1'));
    await wait(0);
    expect(screen.getByTestId('rest').props.children).toBe('set|120|');
  });
});

describe('helpers', () => {
  it('names the rest and the next round in both languages', () => {
    expect(restLabel('exercise')).toBe('Descanso · entre ejercicios');
    expect(restLabel('round')).toBe('Descanso · entre vueltas');
    expect(restLabel('set')).toBe('Descanso');
    const next = { exerciseName: 'Sentadilla búlgara', newExercise: true, round: 2, rounds: 3 };
    expect(restNotificationText(next, 'es').body).toBe(
      'A la barra: Sentadilla búlgara · vuelta 2 de 3',
    );
    expect(
      restNotificationText({ ...next, exerciseName: 'Bulgarian split squat' }, 'en').body,
    ).toBe('Back to the bar: Bulgarian split squat · round 2 of 3');
    // Ungrouped texts do not change.
    expect(
      restNotificationText(
        { exerciseName: 'Remo', setNumber: 2, totalSets: 3, newExercise: false },
        'es',
      ).body,
    ).toBe('A la barra: serie 2 de 3 · Remo');
  });

  it('builds the group title from the member names', () => {
    expect(groupShortName(['Press banca', 'Sentadilla búlgara'])).toBe(
      'Press banca + Sentadilla búlgara',
    );
    expect(groupShortName(['A', 'B', 'C', 'D'])).toBe('A + B + C + D');
  });
});
