import { describe, expect, it, jest } from '@jest/globals';
import { createDomainServices, createInMemoryRepositories } from '@gym/core';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { WorkoutDiff } from '../components/coach/WorkoutDiff';
import { ActiveWorkout } from '../components/workout/ActiveWorkout';
import { DataProvider } from '../data/DataProvider';
import { colors } from '../theme';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);
jest.mock('../lib/useNow', () => ({ useNow: () => Date.now() }));

const METRICS = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};
const wait = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
const colorOf = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never)?.color;

/**
 * Rule: a loaded or confirmed value (kg, its unit and reps alike) uses the primary text color;
 * gray is only for suggestions («anterior») and untouched placeholders.
 */
async function open(members: number) {
  const repos = createInMemoryRepositories();
  const services = createDomainServices(repos);
  const routine = await repos.routines.create({ name: 'Rutina' });
  const day = await repos.routines.addDay(routine.id, { name: 'Día A' });
  const names: Record<string, string> = {};
  const exercises = [];
  for (let i = 0; i < members; i++) {
    const ex = await repos.exercises.create({ name: `Ej ${i + 1}`, muscleGroup: 'chest' });
    names[ex.id] = ex.name;
    exercises.push({ exerciseId: ex.id, plannedSets: [{ reps: '8' }, { reps: '8' }] });
  }
  const planned = await repos.routines.addPlannedExercises(day.id, exercises);
  if (members > 1) {
    await repos.routines.createPlannedGroup(
      day.id,
      planned.map((p) => p.id),
    );
  }
  await repos.routines.setActive(routine.id);
  const workout = await services.startWorkoutFromDay(day.id);
  await render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <DataProvider repositories={repos}>
          <ActiveWorkout
            initial={workout}
            names={names}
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
  return workout;
}

describe('loaded values are primary text, not gray', () => {
  it('Entrenando set row: kg and reps of a completed set share the primary color', async () => {
    await open(1);
    await fireEvent.changeText(screen.getByLabelText('Kg, serie 1'), '80');
    await fireEvent.changeText(screen.getByLabelText('Repeticiones, serie 1'), '8');
    await fireEvent.press(screen.getByLabelText('Completar serie 1'));
    await wait(0);
    const kg = screen.getByLabelText('Kg, serie 1');
    const reps = screen.getByLabelText('Repeticiones, serie 1');
    expect(colorOf(kg)).toBe(colors.textPrimary);
    expect(colorOf(reps)).toBe(colors.textPrimary);
  });

  it('GroupTable: a done cell is primary in its figures and its unit; a pending one is uniformly quiet', async () => {
    await open(2);
    await fireEvent.changeText(screen.getByLabelText('Kg, A1, vuelta 1'), '80');
    await fireEvent.changeText(screen.getByLabelText('Repeticiones, A1, vuelta 1'), '8');
    await fireEvent.press(screen.getByLabelText('Completar A1, vuelta 1'));
    await wait(0);
    const done = screen.getByLabelText(/^A1, vuelta 1, hecha/);
    const figures = within(done).getAllByText(/./)[0]!;
    expect(colorOf(figures)).toBe(colors.textPrimary);
    // The unit has the color of its figures (it used to be a lighter gray).
    expect(colorOf(within(done).getByText('kg'))).toBe(colors.textPrimary);

    // The pending cell of the next round: every part has the same (quiet) color.
    const pending = screen.getByLabelText(/^A1, vuelta 2, /);
    const pendingColors = new Set(within(pending).queryAllByText(/./).map(colorOf));
    expect(pendingColors.size).toBeLessThanOrEqual(1);
    expect(pendingColors.has(colors.textPrimary)).toBe(false);
  });

  it('coach WorkoutDiff: a done set is primary, an undone one is quiet', async () => {
    const row = (completed: boolean, n: number) => ({
      key: `r${n}`,
      number: n,
      done: completed ? '100 kg × 5' : '—',
      completed,
      changed: false,
      added: false,
    });
    await render(
      <WorkoutDiff
        studentFirstName="Juan"
        subtitle="Hoy"
        view={
          {
            name: 'Piernas A',
            changes: 0,
            outsideProgram: false,
            startedAt: new Date().toISOString(),
            durationSeconds: 3600,
            exercises: [
              {
                key: 'e1',
                name: 'Sentadilla',
                skipped: false,
                addedExercise: false,
                extraSets: 0,
                missingSets: 0,
                rows: [row(true, 1), row(false, 2)],
              },
            ],
          } as never
        }
      />,
    );
    expect(colorOf(screen.getByText('100 kg × 5'))).toBe(colors.textPrimary);
    expect(colorOf(screen.getByText('—'))).toBe(colors.textTertiary);
  });
});
