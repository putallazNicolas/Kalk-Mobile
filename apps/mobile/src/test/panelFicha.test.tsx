import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type {
  CoachStudentRoutine,
  CoachWorkoutDetailResponse,
  CoachWorkoutItem,
  SyncPulledChange,
  WorkoutDigest,
  WorkoutPlanDiff,
} from '@gym/core';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import StudentPanelRoute from '../app/alumnos/[studentId]';

import { fail, fakeClient, ok, renderCoach, student } from './coachHarness';
import { router, routeParams } from './routerMock';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);
jest.mock('../lib/useNow', () => ({ useNow: () => Date.now() }));

const mockScreen = ((
  globalThis as { __panelScreen?: { os: string; width: number } }
).__panelScreen ??= { os: 'ios', width: 393 });
jest.mock('react-native/Libraries/Utilities/Platform', () => ({
  __esModule: true,
  default: {
    get OS() {
      return (
        (globalThis as unknown as { __panelScreen?: { os: string } }).__panelScreen?.os ?? 'ios'
      );
    },
    select: (spec: Record<string, unknown>) =>
      spec[
        (globalThis as unknown as { __panelScreen?: { os: string } }).__panelScreen?.os ?? 'ios'
      ] ?? spec.default,
  },
}));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({
    width:
      (globalThis as unknown as { __panelScreen?: { width: number } }).__panelScreen?.width ?? 393,
    height: 900,
    scale: 1,
    fontScale: 1,
  }),
}));

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

function setScreen(os: 'web' | 'ios', width: number) {
  mockScreen.os = os;
  mockScreen.width = width;
}

beforeEach(() => {
  jest.clearAllMocks();
  routeParams.current = { studentId: 'a' };
});
afterEach(() => {
  mockScreen.os = 'ios';
  mockScreen.width = 393;
});

function change(entity: string, id: string, payload: Record<string, unknown>): SyncPulledChange {
  return {
    entity,
    id,
    updatedAt: 'x',
    deletedAt: null,
    payload: { id, ...payload },
    serverSeq: 1,
  } as unknown as SyncPulledChange;
}

function item(id: string, name: string, over: Partial<CoachWorkoutItem> = {}): CoachWorkoutItem {
  const digest = {
    version: 2,
    workoutId: id,
    kind: 'routine',
    name,
    startedAt: ago(0),
    finishedAt: ago(0),
    durationSeconds: 3480,
    completedSets: 16,
    totalSets: 16,
    volumeKg: 1000,
    timedSecondsTotal: 0,
    exerciseCount: 3,
    accessoriesTracked: false,
    exercises: [],
  } as WorkoutDigest;
  const planDiff = {
    addedExercises: [],
    removedExercises: [],
    skippedExercises: [{ plannedExerciseId: 'p3', exerciseId: 'e3' }],
    swappedExercises: [],
    sets: [],
    reordered: false,
    groupsChanged: false,
    asPlanned: false,
  } as WorkoutPlanDiff;
  return { digest, planDiff, outsideProgram: false, comments: [], ...over };
}

function detailOf(id: string, name: string, extra: Partial<CoachWorkoutDetailResponse> = {}) {
  return {
    changes: [
      change('workout', id, {
        name,
        startedAt: ago(0),
        finishedAt: new Date().toISOString(),
        notes: 'La última estuvo pesada',
      }),
      change('workoutExercise', `${id}-we1`, {
        workoutId: id,
        exerciseId: 'e1',
        order: 0,
        origin: 'planned',
        plannedExerciseId: 'p1',
        plannedSets: 1,
        plannedReps: '5',
        plannedSetReps: ['5'],
        skipped: false,
      }),
      change('workoutSet', `${id}-s1`, {
        workoutExerciseId: `${id}-we1`,
        setIndex: 0,
        source: 'planned',
        weightKg: 100,
        reps: 5,
        completed: true,
      }),
    ],
    planDiff: null,
    outsideProgram: false,
    comments: [],
    ...extra,
  } satisfies CoachWorkoutDetailResponse;
}

function routine(): CoachStudentRoutine {
  return {
    routineId: 'r1',
    origin: 'mine',
    assignmentId: 'as1',
    isActive: true,
    archived: false,
    editable: true,
    program: {
      name: 'Fuerza 4 días',
      exercises: [],
      weeks: [
        {
          id: 'w1',
          days: Array.from({ length: 4 }, (_, i) => ({
            id: `d${i}`,
            name: `Día ${i + 1}`,
            groups: [],
            exercises: [],
          })),
        },
      ],
    },
  } as unknown as CoachStudentRoutine;
}

function clientFor(over: Parameters<typeof fakeClient>[0] = {}, name = 'Juan Pérez') {
  return fakeClient({
    students: jest.fn(async () =>
      ok({
        students: [student('a', name, { workoutsSince: 3, linkedAt: '2026-10-08T12:00:00.000Z' })],
      }),
    ),
    getProfile: jest.fn(async () => ok({ displayName: 'Lucía Fernández' })),
    routines: jest.fn(async () => ok({ routines: [routine()] })),
    listAssignments: jest.fn(async () =>
      ok({
        assignments: [
          {
            id: 'as1',
            studentId: 'a',
            routineId: 'as1',
            startWeek: 1,
            name: 'Fuerza 4 días',
            version: 1,
            createdAt: '2026-12-02T15:00:00.000Z',
            updatedAt: '2026-12-02T15:00:00.000Z',
          },
        ],
      }),
    ),
    workouts: jest.fn(async () =>
      ok({
        workouts: [
          item('w1', 'Piernas A', { notes: 'La última estuvo pesada' }),
          item('w2', 'Mi rutina de verano', { outsideProgram: true, planDiff: null }),
        ],
        hasMore: false,
      }),
    ),
    workout: jest.fn(async (_s: string, id: string) =>
      ok(
        detailOf(id, id === 'w1' ? 'Piernas A' : 'Mi rutina de verano', {
          outsideProgram: id === 'w2',
        }),
      ),
    ),
    exercises: jest.fn(async () =>
      ok({ exercises: [{ exerciseId: 'e1', name: 'Sentadilla trasera' }] }),
    ),
    ...over,
  });
}

describe('Panel · ficha del alumno (W3)', () => {
  it('draws three columns at 1440: header, strip without «Semana», list and the first workout', async () => {
    setScreen('web', 1440);
    const client = clientFor();
    await renderCoach(<StudentPanelRoute />, { client });
    expect(await screen.findByText('Juan Pérez')).toBeTruthy();
    expect(screen.getByLabelText('Cambiar programa')).toBeTruthy();
    expect(screen.getByLabelText('Más opciones')).toBeTruthy();
    expect(screen.getAllByText('Fuerza 4 días').length).toBeGreaterThan(0);
    expect(screen.getByText('4 días · asignada el 2 dic')).toBeTruthy();
    expect(screen.queryByText(/Semana \d/)).toBeNull();
    expect(screen.getByText('ENTRENOS')).toBeTruthy();
    expect(screen.getByText('Mi rutina de verano')).toBeTruthy();
    expect(screen.getByText('Fuera del programa')).toBeTruthy();
    expect(screen.getByText('PROGRESO')).toBeTruthy();
    expect(screen.getByText('SUS RUTINAS')).toBeTruthy();
    // Center: the first workout, with the student's note and the composer.
    expect(await screen.findByText(/Nota de Juan: «La última estuvo pesada»/)).toBeTruthy();
    expect(screen.getByLabelText('Comentar este entreno…')).toBeTruthy();
    expect(screen.getByLabelText(/^Piernas A\./).props.accessibilityState.selected).toBe(true);
  });

  it('opening a workout marks it seen, and choosing another loads that one', async () => {
    setScreen('web', 1440);
    const markWorkoutSeen = jest.fn(async (_id: string, at: string) =>
      ok({ lastSeenWorkoutAt: at }),
    );
    const client = clientFor({ markWorkoutSeen });
    await renderCoach(<StudentPanelRoute />, { client });
    await screen.findByText(/Nota de Juan/);
    expect(markWorkoutSeen).toHaveBeenCalledTimes(1);
    expect(client.workout).toHaveBeenCalledWith('a', 'w1');
    await fireEvent.press(screen.getByLabelText(/^Mi rutina de verano\./));
    await waitFor(() => expect(screen.getAllByText('Fuera del programa')).toHaveLength(2));
    expect(client.workout).toHaveBeenCalledWith('a', 'w2');
    expect(markWorkoutSeen).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText(/^Mi rutina de verano\./).props.accessibilityState.selected).toBe(
      true,
    );
  });

  it('Ctrl+Enter sends the comment, a plain Enter does not; a long comment is shown whole', async () => {
    setScreen('web', 1440);
    const long = 'Muy buena la sentadilla de hoy, seguí así. '.repeat(20).trim();
    const createComment = jest.fn(async (_w: string, text: string) =>
      ok({
        comment: {
          id: 'c1',
          workoutId: 'w1',
          authorId: 'coach',
          authorName: 'Lucía',
          text,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      }),
    );
    const client = clientFor({ createComment });
    await renderCoach(<StudentPanelRoute />, { client });
    const field = await screen.findByLabelText('Comentar este entreno…');
    await fireEvent.changeText(field, long);
    await fireEvent(field, 'keyPress', { nativeEvent: { key: 'Enter' } });
    expect(createComment).not.toHaveBeenCalled();
    await fireEvent(field, 'keyPress', { nativeEvent: { key: 'Enter', ctrlKey: true } });
    expect(createComment).toHaveBeenCalledWith('w1', long);
    expect(await screen.findByText(long)).toBeTruthy();
    expect(screen.getByText(/Vos · /)).toBeTruthy();
    expect(screen.getByLabelText('Comentar este entreno…').props.value).toBe('');
  });

  it('a failed send keeps the draft and says why', async () => {
    setScreen('web', 1440);
    const client = clientFor({ createComment: jest.fn(async () => fail('offline')) });
    await renderCoach(<StudentPanelRoute />, { client });
    const field = await screen.findByLabelText('Comentar este entreno…');
    await fireEvent.changeText(field, 'Hola');
    await fireEvent(field, 'keyPress', { nativeEvent: { key: 'Enter', metaKey: true } });
    expect(await screen.findByText(/Sin señal: no se envió/)).toBeTruthy();
    expect(screen.getByLabelText('Comentar este entreno…').props.value).toBe('Hola');
  });

  it('between 1024 and 1279 it is two columns with Rutinas / Progreso / Récords as tabs', async () => {
    setScreen('web', 1100);
    await renderCoach(<StudentPanelRoute />, { client: clientFor() });
    expect(await screen.findByText(/Nota de Juan/)).toBeTruthy();
    expect(screen.getByLabelText('Secciones de la ficha')).toBeTruthy();
    expect(screen.queryByText('SUS RUTINAS')).toBeNull();
    await fireEvent.press(screen.getByText('Rutinas'));
    expect(await screen.findByText('TUYA · ASIGNADA')).toBeTruthy();
    expect(screen.queryByText('ENTRENOS')).toBeNull();
  });

  it('a student with no workouts says so and still shows the strip', async () => {
    setScreen('web', 1440);
    const client = clientFor({
      workouts: jest.fn(async () => ok({ workouts: [], hasMore: false })),
    });
    await renderCoach(<StudentPanelRoute />, { client });
    expect(
      await screen.findByText('Todavía no hizo ningún entreno. Cuando entrene, aparece acá.'),
    ).toBeTruthy();
    expect(screen.getByLabelText('RACHA: 0 sem')).toBeTruthy();
    expect(client.workout).not.toHaveBeenCalled();
  });

  it('long names and a program of several weeks keep working', async () => {
    setScreen('web', 1440);
    const name = 'Juan Sebastián Pérez de la Fuente Benítez Rodríguez';
    const long = 'Entrenamiento de piernas con énfasis en cuádriceps y glúteos, variante A';
    const client = clientFor(
      {
        workouts: jest.fn(async () => ok({ workouts: [item('w1', long)], hasMore: true })),
        workout: jest.fn(async (_s: string, id: string) => ok(detailOf(id, long))),
      },
      name,
    );
    await renderCoach(<StudentPanelRoute />, { client });
    expect(await screen.findByText(name)).toBeTruthy();
    expect(screen.getAllByText(long).length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Ver más entrenos')).toBeTruthy();
  });

  it('read-only: nothing but comments is written', async () => {
    setScreen('web', 1440);
    const writes = {
      assign: jest.fn(),
      updateAssignment: jest.fn(),
      deleteAssignment: jest.fn(),
      cutLink: jest.fn(),
    };
    const client = clientFor(writes);
    await renderCoach(<StudentPanelRoute />, { client });
    await screen.findByText(/Nota de Juan/);
    expect(client.assign).not.toHaveBeenCalled();
    expect(client.updateAssignment).not.toHaveBeenCalled();
    expect(client.deleteAssignment).not.toHaveBeenCalled();
    expect(client.cutLink).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText('Cambiar programa'));
    // Opens the assign window with this student already picked (it writes nothing by itself).
    expect(await screen.findByText('Asignar programa')).toBeTruthy();
    expect(client.assign).not.toHaveBeenCalled();
  });

  it('offline with nothing remembered says it clearly', async () => {
    setScreen('web', 1440);
    const client = clientFor({ students: jest.fn(async () => fail('offline')) });
    await renderCoach(<StudentPanelRoute />, { client });
    expect(await screen.findByText(/Sin señal\. La ficha se baja de internet/)).toBeTruthy();
  });

  it('the phone keeps its own screen: outside the panel it redirects and draws nothing of the panel', async () => {
    setScreen('ios', 393);
    await renderCoach(<StudentPanelRoute />, { client: clientFor() });
    expect(screen.queryByText('ENTRENOS')).toBeNull();
    expect(screen.queryByLabelText('Cambiar programa')).toBeNull();
  });
});
