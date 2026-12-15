import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type {
  CoachStudentRoutine,
  CoachWorkoutDetailResponse,
  CoachWorkoutItem,
  SyncPulledChange,
  WorkoutDigest,
  WorkoutPlanDiff,
} from '@gym/core';
import { fireEvent, screen } from '@testing-library/react-native';

import AlumnosScreen from '../app/(tabs)/alumnos';
import StudentProfileRoute from '../app/alumno/[studentId]/index';
import StudentWorkoutRoute from '../app/alumno/[studentId]/entreno/[workoutId]';
import { weekStartIso } from '../lib/coach/students';
import { fail, fakeClient, ok, renderCoach, student } from './coachHarness';
import { router, routeParams } from './routerMock';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

beforeEach(() => {
  jest.clearAllMocks();
  routeParams.current = {};
  router.canGoBack.mockReturnValue(true);
});

function program(name: string, days: number): CoachStudentRoutine['program'] {
  return {
    name,
    exercises: [],
    weeks: [
      {
        id: 'w1',
        days: Array.from({ length: days }, (_, i) => ({
          id: `d${i}`,
          name: `Día ${i + 1}`,
          groups: [],
          exercises: [],
        })),
      },
    ],
  };
}

function routine(over: Partial<CoachStudentRoutine> = {}): CoachStudentRoutine {
  return {
    routineId: 'r1',
    origin: 'mine',
    assignmentId: 'a1',
    isActive: true,
    archived: false,
    editable: true,
    program: program('Fuerza 4 días', 4),
    ...over,
  };
}

describe('Mis alumnos', () => {
  it('orders by fewest workouts this week, tags idle and never-trained students', async () => {
    const plan = { programName: 'Fuerza 4 días', weeklyTarget: 4 };
    const students = [
      student('a', 'Juan Pérez', {
        workoutsSince: 3,
        lastWorkoutAt: ago(0),
        lastWorkoutName: 'Piernas A',
        ...plan,
      }),
      student('b', 'Lautaro Benítez', { workoutsSince: 0, lastWorkoutAt: ago(9), ...plan }),
      student('c', 'Ana Vega', { workoutsSince: 0, ...plan }),
      student('d', 'Camila Ruiz', { workoutsSince: 1, lastWorkoutAt: ago(4), ...plan }),
    ];
    const client = fakeClient({ students: jest.fn(async () => ok({ students })) });
    await renderCoach(<AlumnosScreen />, { client });
    expect(await screen.findByText('Lautaro Benítez')).toBeTruthy();
    expect(screen.getByText('9 días sin entrenar')).toBeTruthy();
    expect(screen.getByText('Nueva')).toBeTruthy();
    expect(screen.getByLabelText('Esta semana: 2 de 4 alumnos entrenaron')).toBeTruthy();
    const names = screen
      .getAllByRole('button')
      .map((b) => String(b.props.accessibilityLabel ?? ''))
      .filter((l) => /esta semana/.test(l))
      .map((l) => l.split('.')[0]);
    // 0 workouts: Ana (never) before Lautaro (9 days ago); then Camila (1), then Juan (3).
    expect(names).toEqual(['Ana Vega', 'Lautaro Benítez', 'Camila Ruiz', 'Juan Pérez']);
    expect(screen.getAllByText('0/4').length).toBeGreaterThan(0);
    expect(screen.getByText('Fuerza 4 días · Piernas A · hoy')).toBeTruthy();
    expect(client.routines).not.toHaveBeenCalled();
  });

  it('with 30 students and long names shows the search and filters by name', async () => {
    const students = Array.from({ length: 30 }, (_, i) =>
      student(`s${i}`, `Alumno con un nombre larguísimo número ${i + 1} González Rodríguez`, {
        workoutsSince: i % 4,
        lastWorkoutAt: ago(i % 6),
      }),
    );
    students[3] = student('s3', 'Rocío Paz', { workoutsSince: 1, lastWorkoutAt: ago(1) });
    const client = fakeClient({ students: jest.fn(async () => ok({ students })) });
    await renderCoach(<AlumnosScreen />, { client });
    const search = await screen.findByLabelText('Buscar alumno');
    expect(screen.getByLabelText(/Esta semana: \d+ de 30 alumnos entrenaron/)).toBeTruthy();
    await fireEvent.changeText(search, 'rocio');
    expect(screen.getByText('Rocío Paz')).toBeTruthy();
    expect(screen.queryByText(/número 1 /)).toBeNull();
    await fireEvent.changeText(search, 'zzz');
    expect(screen.getByText('Nadie se llama así entre tus alumnos.')).toBeTruthy();
  });

  it('with up to 10 students there is no search; one student reads in the singular', async () => {
    const client = fakeClient({
      students: jest.fn(async () =>
        ok({ students: [student('a', 'Juan Pérez', { workoutsSince: 1, lastWorkoutAt: ago(0) })] }),
      ),
    });
    await renderCoach(<AlumnosScreen />, { client });
    expect(await screen.findByText('Juan Pérez')).toBeTruthy();
    expect(screen.queryByLabelText('Buscar alumno')).toBeNull();
    expect(screen.getByLabelText('Esta semana: 1 de 1 alumnos entrenaron')).toBeTruthy();
  });

  it('opens the profile of a student and asks the server for this week only', async () => {
    const client = fakeClient({
      students: jest.fn(async () => ok({ students: [student('a', 'Juan Pérez')] })),
    });
    await renderCoach(<AlumnosScreen />, { client });
    await fireEvent.press(await screen.findByRole('button', { name: /^Juan Pérez/ }));
    expect(router.push).toHaveBeenCalledWith('/alumno/a');
    expect(client.students).toHaveBeenCalledWith(weekStartIso(new Date()));
  });
});

function item(
  id: string,
  over: Partial<CoachWorkoutItem> = {},
  asPlanned = false,
): CoachWorkoutItem {
  const digest = {
    version: 2,
    workoutId: id,
    kind: 'routine',
    name: `Entreno ${id}`,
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
    asPlanned,
  } as WorkoutPlanDiff;
  return { digest, planDiff, outsideProgram: false, comments: [], ...over };
}

describe('Ficha del alumno', () => {
  async function renderProfile(over: Parameters<typeof fakeClient>[0] = {}) {
    routeParams.current = { studentId: 'a' };
    const client = fakeClient({
      students: jest.fn(async () =>
        ok({
          students: [
            student('a', 'Juan Pérez', {
              workoutsSince: 3,
              lastWorkoutAt: ago(0),
              linkedAt: '2026-10-08T12:00:00.000Z',
            }),
          ],
        }),
      ),
      routines: jest.fn(async () =>
        ok({
          routines: [
            routine(),
            routine({
              routineId: 'r2',
              origin: 'otherCoach',
              authorName: 'Martín',
              isActive: false,
              program: program('Hipertrofia', 3),
            }),
            routine({
              routineId: 'r3',
              origin: 'student',
              isActive: false,
              program: program('Mi rutina de verano', 3),
            }),
          ],
        }),
      ),
      listAssignments: jest.fn(async () =>
        ok({
          assignments: [
            {
              id: 'a1',
              studentId: 'a',
              routineId: 'r1',
              startWeek: 1,
              name: 'Fuerza 4 días',
              version: 1,
              createdAt: new Date(Date.now() - 15 * DAY).toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ],
        }),
      ),
      workouts: jest.fn(async () =>
        ok({
          workouts: [
            item('1', { notes: 'La última estuvo pesada' }),
            item('2', { outsideProgram: true, planDiff: null }),
            item('3', {
              planDiff: { ...item('3').planDiff!, skippedExercises: [], asPlanned: true },
            }),
          ],
          hasMore: false,
        }),
      ),
      ...over,
    });
    await renderCoach(<StudentProfileRoute />, { client });
    return client;
  }

  it('shows the header, program without weeks, and the three numbers', async () => {
    await renderProfile();
    expect(await screen.findByText('Juan Pérez')).toBeTruthy();
    expect(await screen.findByText(/también entrena con Martín/)).toBeTruthy();
    expect(screen.getByText('Fuerza 4 días')).toBeTruthy();
    // V3: a one-week program never talks about program weeks.
    expect(await screen.findByText('PROGRAMA')).toBeTruthy();
    expect(screen.queryByText(/Semana \d+ de \d+/)).toBeNull();
    expect(screen.getByLabelText('SEMANA: 3/4')).toBeTruthy();
  });

  it('lists workouts with «N cambios», «Fuera del programa» and «Igual al programa»', async () => {
    await renderProfile();
    expect(await screen.findByText('Entreno 1')).toBeTruthy();
    expect(screen.getByText('1 cambio')).toBeTruthy();
    expect(screen.getByText('Fuera del programa')).toBeTruthy();
    expect(screen.getByText('Igual al programa')).toBeTruthy();
    expect(screen.getByText('La última estuvo pesada')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /^Entreno 1/ }));
    expect(router.push).toHaveBeenCalledWith('/alumno/a/entreno/1');
  });

  it('Rutinas shows every origin, read only', async () => {
    await renderProfile();
    await fireEvent.press(await screen.findByText('Rutinas'));
    expect(await screen.findByText('TUYA · ASIGNADA')).toBeTruthy();
    expect(screen.getByText('DE OTRO PROFE')).toBeTruthy();
    expect(screen.getByText('DE JUAN')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /editar|borrar/i })).toBeNull();
  });

  it('a student who never trained has an empty Entrenos list', async () => {
    await renderProfile({
      workouts: jest.fn(async () => ok({ workouts: [], hasMore: false })),
    });
    expect(await screen.findByText(/Todavía no hizo ningún entreno/)).toBeTruthy();
  });

  it('pages the workouts and says so when the next page fails, keeping what is there', async () => {
    const workouts = jest
      .fn<(id: string, page?: { cursor?: string; limit?: number }) => ReturnType<typeof ok>>()
      .mockImplementationOnce(async () =>
        ok({ workouts: [item('1')], cursor: 'c1', hasMore: true }),
      )
      .mockImplementationOnce(async () => fail('offline') as never)
      .mockImplementationOnce(async () => ok({ workouts: [item('9')], hasMore: false }));
    await renderProfile({ workouts });
    await fireEvent.press(await screen.findByRole('button', { name: 'Ver más entrenos' }));
    expect(await screen.findByText(/no pudimos traer los siguientes/i)).toBeTruthy();
    expect(screen.getByText('Entreno 1')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Entreno 9')).toBeTruthy();
    expect(workouts).toHaveBeenLastCalledWith('a', { limit: 20, cursor: 'c1' });
    expect(screen.queryByRole('button', { name: 'Ver más entrenos' })).toBeNull();
  });

  it('without signal and nothing downloaded asks to retry instead of showing an empty profile', async () => {
    routeParams.current = { studentId: 'a' };
    const client = fakeClient({ students: jest.fn(() => fail('offline')) });
    await renderCoach(<StudentProfileRoute />, { client });
    expect(await screen.findByText(/Sin señal\. La ficha se baja de internet/)).toBeTruthy();
  });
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

describe('WorkoutDiff', () => {
  it('marks changed sets, shows the plan, AGREGÓ, SALTEÓ and the day note', async () => {
    routeParams.current = { studentId: 'a', workoutId: 'w1' };
    const detail: CoachWorkoutDetailResponse = {
      changes: [
        change('workout', 'w1', {
          name: 'Piernas A',
          startedAt: ago(0),
          finishedAt: new Date(Date.now() + 58 * 60_000).toISOString(),
          notes: 'La última estuvo pesada',
        }),
        change('workoutExercise', 'we1', {
          workoutId: 'w1',
          exerciseId: 'e1',
          order: 0,
          origin: 'planned',
          plannedExerciseId: 'p1',
          plannedSets: 3,
          plannedReps: '5',
          plannedSetReps: ['5', '5', '5'],
          skipped: false,
        }),
        change('workoutSet', 's1', {
          workoutExerciseId: 'we1',
          setIndex: 0,
          source: 'planned',
          weightKg: 100,
          reps: 5,
          completed: true,
        }),
        change('workoutSet', 's2', {
          workoutExerciseId: 'we1',
          setIndex: 1,
          source: 'planned',
          weightKg: 100,
          reps: 5,
          completed: true,
        }),
        change('workoutSet', 's3', {
          workoutExerciseId: 'we1',
          setIndex: 2,
          source: 'planned',
          weightKg: 102.5,
          reps: 4,
          completed: true,
        }),
        change('workoutSet', 's4', {
          workoutExerciseId: 'we1',
          setIndex: 3,
          source: 'added',
          weightKg: 100,
          reps: 5,
          completed: true,
        }),
        change('workoutExercise', 'we2', {
          workoutId: 'w1',
          exerciseId: 'e2',
          order: 1,
          origin: 'planned',
          plannedExerciseId: 'p2',
          plannedSets: 1,
          plannedReps: '12',
          plannedSetReps: ['12'],
          skipped: true,
        }),
        change('workoutSet', 's5', {
          workoutExerciseId: 'we2',
          setIndex: 0,
          source: 'planned',
          weightKg: 45,
          reps: 12,
          completed: false,
        }),
      ],
      planDiff: {
        addedExercises: [],
        removedExercises: [],
        skippedExercises: [{ plannedExerciseId: 'p2', exerciseId: 'e2' }],
        swappedExercises: [],
        sets: [
          {
            plannedExerciseId: 'p1',
            exerciseId: 'e1',
            added: 1,
            missing: 0,
            repsChanged: [{ setIndex: 2, planned: '5', done: '4' }],
            durationChanged: [],
            weightChanged: [{ setIndex: 2, planned: '100', done: '102.5' }],
          },
        ],
        reordered: false,
        groupsChanged: false,
        asPlanned: false,
      },
      outsideProgram: false,
      comments: [],
    };
    const client = fakeClient({
      workout: jest.fn(async () => ok(detail)),
      exercises: jest.fn(async () =>
        ok({
          exercises: [
            { exerciseId: 'e1', name: 'Sentadilla trasera' },
            { exerciseId: 'e2', name: 'Camilla femoral' },
          ],
        }),
      ),
      students: jest.fn(async () => ok({ students: [student('a', 'Juan Pérez')] })),
    });
    await renderCoach(<StudentWorkoutRoute />, { client });
    expect(await screen.findByText('Piernas A')).toBeTruthy();
    expect(screen.getByText('3 cambios respecto del programa')).toBeTruthy();
    expect(screen.getByText('Sentadilla trasera')).toBeTruthy();
    expect(screen.getByText('102,5 kg × 4')).toBeTruthy();
    expect(screen.getByText('plan 100 kg × 5')).toBeTruthy();
    expect(screen.getByText('AGREGÓ')).toBeTruthy();
    expect(screen.getByText('+1 serie')).toBeTruthy();
    expect(screen.getAllByText('SALTEÓ').length).toBeGreaterThan(0);
    expect(screen.getByText(/Nota de Juan: «La última estuvo pesada»/)).toBeTruthy();
    expect(screen.getByLabelText('Comentar este entreno…')).toBeTruthy();
  });

  it('shows the comments of the coach and sends a new one through the client', async () => {
    routeParams.current = { studentId: 'a', workoutId: 'w3' };
    const at = new Date().toISOString();
    const mine = {
      id: 'c1',
      workoutId: 'w3',
      authorId: 'me',
      authorName: 'Lucía',
      text: 'Bien ahí.',
      createdAt: at,
      updatedAt: at,
    };
    const created = { ...mine, id: 'c2', text: 'Subí 2,5 kg.' };
    const createComment = jest.fn(async (_id: string, _text: string) => ok({ comment: created }));
    const client = fakeClient({
      workout: jest.fn(async () =>
        ok({
          changes: [change('workout', 'w3', { name: 'Piernas A', startedAt: ago(0) })],
          planDiff: null,
          outsideProgram: false,
          comments: [mine],
        }),
      ),
      exercises: jest.fn(async () => ok({ exercises: [] })),
      students: jest.fn(async () => ok({ students: [student('a', 'Juan Pérez')] })),
      createComment,
    });
    await renderCoach(<StudentWorkoutRoute />, { client });
    expect(await screen.findByText('Bien ahí.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Comentar este entreno…'), 'Subí 2,5 kg.');
    await fireEvent.press(screen.getByLabelText('Enviar comentario'));
    expect(await screen.findByText('Subí 2,5 kg.')).toBeTruthy();
    expect(createComment).toHaveBeenCalledWith('w3', 'Subí 2,5 kg.');
  });

  it('opening a workout marks it seen (fire and forget: offline changes nothing on screen)', async () => {
    routeParams.current = { studentId: 'a', workoutId: 'w5' };
    const startedAt = ago(1);
    const detail = {
      changes: [change('workout', 'w5', { name: 'Piernas A', startedAt })],
      planDiff: null,
      outsideProgram: false,
      comments: [],
    };
    const markWorkoutSeen = jest.fn(async (_id: string, _at: string) => fail('offline'));
    const client = fakeClient({
      workout: jest.fn(async () => ok(detail)),
      exercises: jest.fn(async () => ok({ exercises: [] })),
      students: jest.fn(async () => ok({ students: [student('a', 'Juan Pérez')] })),
      markWorkoutSeen,
    });
    await renderCoach(<StudentWorkoutRoute />, { client });
    expect(await screen.findByText('Piernas A')).toBeTruthy();
    expect(markWorkoutSeen).toHaveBeenCalledTimes(1);
    expect(markWorkoutSeen).toHaveBeenCalledWith('a', new Date(startedAt).toISOString());
  });

  it('an outside-program workout says so instead of counting changes', async () => {
    routeParams.current = { studentId: 'a', workoutId: 'w2' };
    const client = fakeClient({
      workout: jest.fn(async () =>
        ok({
          changes: [change('workout', 'w2', { name: 'Mi rutina de verano', startedAt: ago(1) })],
          planDiff: null,
          outsideProgram: true,
          comments: [],
        } as CoachWorkoutDetailResponse),
      ),
    });
    await renderCoach(<StudentWorkoutRoute />, { client });
    expect(await screen.findByText('Mi rutina de verano')).toBeTruthy();
    expect(screen.getByText('Fuera del programa')).toBeTruthy();
  });
});
