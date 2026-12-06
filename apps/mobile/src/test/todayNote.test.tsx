import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import {
  createDomainServices,
  createInMemoryRepositories,
  type PreviousPerformance,
  type Repositories,
} from '@gym/core';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ActiveWorkout } from '../components/workout/ActiveWorkout';
import { DataProvider } from '../data/DataProvider';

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

const METRICS = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};
const wait = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

beforeEach(() => {
  routeParams.current = {};
});
afterEach(() => {
  jest.restoreAllMocks();
});

interface OpenOptions {
  previousNote?: string;
  /** Number of exercises; the last one is the open one (the others get done). */
  exercises?: number;
  todayNote?: string;
  /** Today's note of the first (done) exercise. */
  doneNote?: string;
}

async function open({ previousNote, exercises = 1, todayNote, doneNote }: OpenOptions = {}) {
  const repos: Repositories = createInMemoryRepositories();
  const services = createDomainServices(repos);
  const catalog = (await repos.exercises.list()).filter((e) => !/plancha/i.test(e.name));
  const picked = catalog.slice(0, exercises);
  const free = await services.startFreeWorkout();
  const added = await services.addExercisesToWorkout(
    free.id,
    picked.map((e) => e.id),
  );
  for (const ex of added.exercises.slice(0, -1))
    for (const s of ex.sets) await services.completeSet(s.id, { weightKg: 50, reps: 10 });
  const first = added.exercises[0]!;
  if (doneNote) await repos.workouts.updateWorkoutExercise(first.id, { note: doneNote });
  const last = added.exercises.at(-1)!;
  await repos.workouts.addSet(last.id);
  if (todayNote) await repos.workouts.updateWorkoutExercise(last.id, { note: todayNote });
  const initial = (await repos.workouts.getById(free.id))!;
  const previous: Record<string, PreviousPerformance> = previousNote
    ? {
        [last.exerciseId]: {
          workoutId: 'old',
          date: '2026-12-01T10:00:00.000Z',
          sets: [{ setIndex: 0, weightKg: 45, reps: 12 }],
          note: previousNote,
        },
      }
    : {};
  await render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <DataProvider repositories={repos}>
          <ActiveWorkout
            initial={initial}
            names={Object.fromEntries(catalog.map((e) => [e.id, e.name]))}
            previous={previous}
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
  const stored = async () =>
    (await repos.workouts.getById(free.id))!.exercises.find((e) => e.id === last.id)!.note;
  const storedFirst = async () =>
    (await repos.workouts.getById(free.id))!.exercises.find((e) => e.id === first.id)!.note;
  return { repos, services, last, free, stored, storedFirst, name: picked.at(-1)!.name };
}

describe('"Nota de hoy" in the card footer', () => {
  it('"+ Serie" and "Nota de hoy" share the row; the shortcuts chain with " · "; Listo saves', async () => {
    const { stored } = await open();
    expect(screen.getByLabelText('Agregar serie')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Nota de hoy'));
    expect(screen.getByText('La próxima vez: «La última vez».')).toBeTruthy();
    for (const chip of ['Pesada', 'Liviana', 'Molestia', 'Buena técnica'])
      expect(screen.getByLabelText(chip)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Pesada'));
    expect(screen.getByLabelText('Texto de la nota de hoy').props.value).toBe('Pesada');
    await fireEvent.press(screen.getByLabelText('Molestia'));
    expect(screen.getByLabelText('Texto de la nota de hoy').props.value).toBe('Pesada · Molestia');
    await fireEvent.press(screen.getByLabelText('Listo'));
    await wait(10);
    expect(await stored()).toBe('Pesada · Molestia');
    // The second button now shows the text.
    expect(screen.getByLabelText('Nota de hoy: Pesada · Molestia')).toBeTruthy();
  });

  it('Borrar + Listo clears it; tapping outside saves', async () => {
    const { stored } = await open({ todayNote: 'me dolió el hombro' });
    await fireEvent.press(screen.getByLabelText('Nota de hoy: me dolió el hombro'));
    await fireEvent.press(screen.getByLabelText('Borrar'));
    await fireEvent.press(screen.getByLabelText('Listo'));
    await wait(10);
    expect(await stored()).toBeFalsy();

    await fireEvent.press(screen.getByLabelText('Nota de hoy'));
    await fireEvent.changeText(screen.getByLabelText('Texto de la nota de hoy'), 'Liviana 💪');
    await fireEvent.press(screen.getByLabelText('Guardar y cerrar'));
    await wait(10);
    expect(await stored()).toBe('Liviana 💪');
  });

  it("the rest bar hides while writing today's note too", async () => {
    await open();
    await fireEvent.changeText(screen.getByLabelText('Kg, serie 1'), '60');
    await fireEvent.changeText(screen.getByLabelText('Repeticiones, serie 1'), '10');
    await fireEvent.press(screen.getByLabelText('Completar serie 1'));
    await wait(30);
    expect(screen.getByText('REST BAR')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Nota de hoy'));
    expect(screen.queryByText('REST BAR')).toBeNull();
    expect(screen.getByTestId('note-rest-chip')).toBeTruthy();
  });
});

describe('LastTimeNote', () => {
  it('shows the previous session note, read-only, under the pinned note', async () => {
    await open({ previousNote: 'Llegué, pero la última costó mucho' });
    const note = screen.getByTestId('last-time-note');
    expect(note).toBeTruthy();
    expect(screen.getByText('Llegué, pero la última costó mucho').props.numberOfLines).toBe(1);
    // Read-only: no button for it.
    expect(screen.queryByLabelText(/^Nota de hoy: Llegué/)).toBeNull();
  });

  it('is absent when the previous session has no note', async () => {
    await open();
    expect(screen.queryByTestId('last-time-note')).toBeNull();
  });

  it("is never today's note", async () => {
    await open({ todayNote: 'solo de hoy' });
    expect(screen.queryByTestId('last-time-note')).toBeNull();
  });
});

describe('ExerciseDoneRow', () => {
  it('shows no note line when there is no note', async () => {
    await open({ exercises: 2 });
    expect(screen.queryByLabelText(/^Nota de hoy: /)).toBeNull();
  });

  it('shows the note line of a done exercise; tapping it opens the NoteComposer', async () => {
    const { storedFirst } = await open({ exercises: 2, doneNote: 'Pesada' });
    const line = screen.getByLabelText('Nota de hoy: Pesada');
    expect(line).toBeTruthy();
    await fireEvent.press(line);
    const field = screen.getByLabelText('Texto de la nota de hoy');
    expect(field.props.value).toBe('Pesada');
    await fireEvent.changeText(field, 'Pesada · Molestia');
    await fireEvent.press(screen.getByLabelText('Listo'));
    await wait(10);
    expect(await storedFirst()).toBe('Pesada · Molestia');
  });
});

describe('"La última vez" in the data layer', () => {
  it('only the last finished, non-deleted session, never the current workout', async () => {
    const repos: Repositories = createInMemoryRepositories();
    let clock = Date.parse('2026-12-01T10:00:00Z');
    const services = createDomainServices(repos, { now: () => new Date(clock) });
    const catalog = await repos.exercises.list();
    const exerciseId = catalog[0]!.id;

    async function session(note: string | null) {
      const w = await services.startFreeWorkout();
      const added = await services.addExercisesToWorkout(w.id, [exerciseId]);
      const ex = added.exercises[0]!;
      await services.completeSet(ex.sets[0]!.id, { weightKg: 50, reps: 10 });
      if (note) await repos.workouts.updateWorkoutExercise(ex.id, { note });
      clock += 30 * 60_000;
      await services.finishWorkout(w.id);
      clock += 86_400_000;
      return w.id;
    }

    await session('vieja');
    const second = await session('la de ayer');
    expect((await services.getPreviousPerformance(exerciseId))?.note).toBe('la de ayer');

    // Deleting the last session falls back to the one before, not to a deleted note.
    await repos.workouts.softDelete(second);
    expect((await services.getPreviousPerformance(exerciseId))?.note).toBe('vieja');

    // The note of the workout in progress is never "la última vez".
    const current = await services.startFreeWorkout();
    const added = await services.addExercisesToWorkout(current.id, [exerciseId]);
    await repos.workouts.updateWorkoutExercise(added.exercises[0]!.id, { note: 'de hoy' });
    const prev = await services.getPreviousPerformance(exerciseId, {
      excludeWorkoutId: current.id,
    });
    expect(prev?.note).toBe('vieja');
  });
});

describe('GroupTable panel and timed exercises', () => {
  async function openGroup() {
    const repos: Repositories = createInMemoryRepositories();
    const services = createDomainServices(repos);
    const catalog = await repos.exercises.list();
    const [a, b] = catalog.filter((e) => !/plancha/i.test(e.name));
    const free = await services.startFreeWorkout();
    const added = await services.addExercisesToWorkout(free.id, [a!.id, b!.id]);
    await repos.workouts.createWorkoutGroup(free.id, [
      added.exercises[0]!.id,
      added.exercises[1]!.id,
    ]);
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
    return { repos, free, first: added.exercises[0]!, firstName: a!.name };
  }

  it('the panel has a "Hoy" button for the member that is up, with its own note', async () => {
    const { repos, free, first, firstName } = await openGroup();
    await fireEvent.press(screen.getByLabelText(`Nota de hoy de ${firstName}`));
    await fireEvent.changeText(screen.getByLabelText('Texto de la nota de hoy'), 'Pesada');
    await fireEvent.press(screen.getByLabelText('Listo'));
    await wait(10);
    const after = (await repos.workouts.getById(free.id))!;
    expect(after.exercises.find((e) => e.id === first.id)!.note).toBe('Pesada');
    // One note per member, not per group.
    expect(after.exercises.filter((e) => e.note)).toHaveLength(1);
    expect(screen.getByLabelText(`Nota de hoy de ${firstName}: Pesada`)).toBeTruthy();
  });

  it('a timed exercise has the same footer', async () => {
    const repos: Repositories = createInMemoryRepositories();
    const services = createDomainServices(repos);
    const catalog = await repos.exercises.list();
    const plank = catalog.find((e) => /plancha/i.test(e.name))!;
    const free = await services.startFreeWorkout();
    await services.addExercisesToWorkout(free.id, [plank.id]);
    const initial = (await repos.workouts.getById(free.id))!;
    await render(
      <GestureHandlerRootView>
        <SafeAreaProvider initialMetrics={METRICS}>
          <DataProvider repositories={repos}>
            <ActiveWorkout
              initial={initial}
              names={{ [plank.id]: plank.name }}
              previous={{}}
              bests={{}}
              unit="kg"
              restTimerEnabled
              restNotifications="off"
              timed={{ [plank.id]: { usesLoad: false } }}
            />
          </DataProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>,
    );
    await wait(0);
    expect(screen.getByLabelText('Agregar serie')).toBeTruthy();
    expect(screen.getByLabelText('Nota de hoy')).toBeTruthy();
  });
});
