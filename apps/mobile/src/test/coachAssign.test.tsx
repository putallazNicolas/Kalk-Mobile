import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { CoachLink, ProgramAssignment } from '@gym/core';
import { fireEvent, screen } from '@testing-library/react-native';

import AssignSheet from '../app/asignar/[routineId]';
import AssignReview from '../app/asignar/revisar';
import { assignDraft } from '../lib/coach/assignDraft';

import {
  createInMemoryRepositories,
  fakeCoachClient,
  makeRoutine,
  renderWith,
  settle,
} from './assignHarness';
import { router, routeParams } from './routerMock';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);

const link = (i: number, name = `Alumno ${i}`): CoachLink => ({
  id: `l${i}`,
  status: 'active',
  createdAt: '2026-12-01T00:00:00.000Z',
  consentAt: '2026-12-01T00:00:00.000Z',
  other: { userId: `u${i}`, displayName: name, email: `a${i}@example.com` },
});

const activeRoutine = (name: string) => ({
  routineId: `r-${name}`,
  origin: 'mine' as const,
  isActive: true,
  archived: false,
  editable: true,
  program: { name, weeks: [], exercises: [] },
});

const assignment = (studentId: string, name: string, source?: string): ProgramAssignment => ({
  id: `as-${studentId}`,
  studentId,
  routineId: `as-${studentId}`,
  ...(source ? { sourceRoutineId: source } : {}),
  startWeek: 0,
  name,
  version: 1,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-02T00:00:00.000Z',
});

beforeEach(() => {
  router.push.mockClear();
  router.dismissTo.mockClear();
  assignDraft.clear();
});

describe('AssignSheet', () => {
  it('lists 30 students with long names, searches, and carries the picks to the review', async () => {
    const repos = createInMemoryRepositories();
    const routineId = await makeRoutine(repos, 'Fuerza 4 días');
    routeParams.current = { routineId };
    const links = Array.from({ length: 30 }, (_, i) =>
      link(
        i,
        i === 3
          ? 'María Fernanda González Rodríguez de la Vega y Pérez'
          : `Alumno ${String(i).padStart(2, '0')}`,
      ),
    );
    const client = fakeCoachClient({
      listLinks: jest.fn(async () => ({
        ok: true as const,
        value: { asCoach: links, asStudent: [] },
      })),
      listAssignments: jest.fn(async (id: string) => ({
        ok: true as const,
        value: {
          assignments: id === 'u1' ? [assignment('u1', 'Hipertrofia', routineId)] : [],
        },
      })),
      routines: jest.fn(async (id: string) => ({
        ok: true as const,
        value: { routines: id === 'u1' ? [activeRoutine('Hipertrofia')] : [] },
      })),
    });
    await renderWith(repos, <AssignSheet />, client);
    await screen.findByText('Asignar a…');

    expect(client.routines).toHaveBeenCalledTimes(30);
    expect(screen.getAllByRole('checkbox')).toHaveLength(30);
    expect(screen.getByText('Hoy: Hipertrofia')).toBeTruthy();
    expect(screen.getAllByText('Hoy: Sin programa')).toHaveLength(29);
    // The continue button is off until somebody is picked.
    expect(screen.getByRole('button', { name: 'Elegí alumnos' })).toBeDisabled();

    await fireEvent.changeText(screen.getByLabelText('Buscar alumno'), 'gonzalez');
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    await fireEvent.press(screen.getByRole('checkbox'));
    await fireEvent.changeText(screen.getByLabelText('Buscar alumno'), 'zzz');
    expect(screen.getByText(/Ningún alumno coincide/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Buscar alumno'), 'Alumno 01');
    await fireEvent.press(screen.getByRole('checkbox'));
    expect(screen.getByText('2 elegidos')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Seguir · 2 alumnos' }));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/asignar/revisar',
      params: { routineId },
    });
    expect(assignDraft.get().map((s) => [s.userId, s.hasThisProgram])).toEqual([
      ['u1', true],
      ['u3', false],
    ]);
  });

  it('says there is no signal and offers to retry', async () => {
    const repos = createInMemoryRepositories();
    const routineId = await makeRoutine(repos, 'Fuerza');
    routeParams.current = { routineId };
    const listLinks = jest
      .fn<() => Promise<never>>()
      .mockResolvedValueOnce({ ok: false, reason: 'offline' } as never)
      .mockResolvedValue({ ok: true, value: { asCoach: [link(1)], asStudent: [] } } as never);
    const client = fakeCoachClient({ listLinks: listLinks as never });
    await renderWith(repos, <AssignSheet />, client);
    await screen.findByText(/Sin señal/);
    await fireEvent.press(screen.getByText('Reintentar'));
    await screen.findByText('Alumno 1');
  });

  it('invites to invite when there are no students', async () => {
    const repos = createInMemoryRepositories();
    const routineId = await makeRoutine(repos, 'Fuerza');
    routeParams.current = { routineId };
    const client = fakeCoachClient({
      listLinks: jest.fn(async () => ({
        ok: true as const,
        value: { asCoach: [], asStudent: [] },
      })),
    });
    await renderWith(repos, <AssignSheet />, client);
    await screen.findByText('Todavía no tenés alumnos');
  });
});

describe('AssignReview', () => {
  async function review(assign: unknown) {
    const repos = createInMemoryRepositories();
    const routineId = await makeRoutine(repos, 'Fuerza 4 días');
    routeParams.current = { routineId };
    assignDraft.set([
      { userId: 'u1', displayName: 'Juan Pérez', email: 'j@x.com', hasThisProgram: true },
      { userId: 'u2', displayName: 'Tomás Sosa', email: 't@x.com', hasThisProgram: false },
    ]);
    const client = fakeCoachClient({ assign: assign as never });
    await renderWith(repos, <AssignReview />, client);
    await screen.findByText('Asignar a 2 alumnos');
    return { client, routineId };
  }

  it('sends the whole program to every student and confirms', async () => {
    const assign = jest.fn(async () => ({ ok: true as const, value: { assignments: [] } }));
    const { routineId } = await review(assign);
    expect(screen.getByText(/Juan ya tenía este programa: se le manda de nuevo\./)).toBeTruthy();
    // V3 routines are one week that repeats: no start week to pick, no program weeks anywhere.
    expect(screen.queryByText('Empieza en la semana')).toBeNull();
    expect(screen.queryByText(/semana/i)).toBeNull();
    await fireEvent.press(screen.getByText('Asignar a 2 alumnos'));
    await settle();
    expect(assign).toHaveBeenCalledTimes(1);
    const request = (assign.mock.calls[0] as unknown as [Record<string, unknown>])[0];
    expect(request).toMatchObject({
      studentIds: ['u1', 'u2'],
      sourceRoutineId: routineId,
      startWeek: 0,
      program: { name: 'Fuerza 4 días' },
    });
    const program = request.program as {
      weeks: { days: { exercises: { plannedSets: unknown[] }[] }[] }[];
    };
    expect(program.weeks[0]?.days).toHaveLength(2);
    expect(program.weeks[0]?.days[0]?.exercises[0]?.plannedSets[0]).toEqual({
      reps: '5',
      weightKg: 100,
    });
    await screen.findByText('Asignado');
    expect(screen.getByText(/asignado a Juan y Tomás/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Listo'));
    expect(router.dismissTo).toHaveBeenCalledWith('/(tabs)/rutinas');
  });

  it('never pretends it worked: offline keeps the button and says nothing was assigned', async () => {
    const assign = jest.fn(async () => ({ ok: false as const, reason: 'offline' as const }));
    await review(assign);
    await fireEvent.press(screen.getByText('Asignar a 2 alumnos'));
    await settle();
    expect(screen.getByText(/Sin señal.*No se asignó nada/)).toBeTruthy();
    expect(screen.queryByText('Asignado')).toBeNull();
    expect(screen.getByText('Asignar a 2 alumnos')).toBeTruthy();
  });

  it('explains a student who is no longer linked (404)', async () => {
    await review(jest.fn(async () => ({ ok: false as const, reason: 'not_found' as const })));
    await fireEvent.press(screen.getByText('Asignar a 2 alumnos'));
    await settle();
    expect(screen.getByText(/ya no está vinculado/)).toBeTruthy();
  });
});
