import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, screen } from '@testing-library/react-native';
import { act } from 'react';

import AssignReview from '../app/asignar/revisar';
import DayScreen from '../app/rutina/dia/[dayId]';
import EditPlannedExerciseSheet from '../app/rutina/ejercicio/[plannedId]';
import { adjustStore } from '../lib/coach/adjustStore';
import { assignDraft } from '../lib/coach/assignDraft';
import { buildProgramDoc } from '../lib/coach/programDoc';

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

const okAssign = () => jest.fn(async () => ({ ok: true as const, value: { assignments: [] } }));

async function setup(assign: ReturnType<typeof okAssign>) {
  const repos = createInMemoryRepositories();
  const routineId = await makeRoutine(repos, 'Fuerza 4 días');
  routeParams.current = { routineId };
  assignDraft.set([
    { userId: 'u1', displayName: 'Juan Pérez', email: 'j@x.com', hasThisProgram: false },
    { userId: 'u2', displayName: 'Tomás Sosa', email: 't@x.com', hasThisProgram: false },
  ]);
  const client = fakeCoachClient({ assign: assign as never });
  return { repos, routineId, client };
}

/** What the coach does in the editor for Juan: 105 kg on the first exercise of the first day. */
async function adjustJuan(repos: ReturnType<typeof createInMemoryRepositories>, routineId: string) {
  const base = await buildProgramDoc(repos, routineId);
  await adjustStore.begin(repos, {
    userId: 'u1',
    displayName: 'Juan Pérez',
    routineId,
    base: base!,
  });
  const copy = adjustStore.getOverride()!;
  const day = (await copy.routines.getById(routineId))!.days[0]!;
  const planned = day.exercises[0]!;
  await copy.routines.updatePlannedExercise(planned.id, {
    plannedSets: planned.plannedSets.map((s) => ({ ...s, weightKg: 105 })),
  });
  await act(async () => adjustStore.end());
  return base!;
}

beforeEach(() => {
  router.push.mockClear();
  router.back.mockClear();
  adjustStore.clear();
  assignDraft.clear();
});

describe('«Ajustar» per student', () => {
  it('opens the day editor on a private copy and leaves the coach routine untouched', async () => {
    const { repos, routineId, client } = await setup(okAssign());
    await renderWith(repos, <AssignReview />, client);
    await screen.findByText('Asignar a 2 alumnos');
    expect(screen.getAllByText('Igual al programa')).toHaveLength(2);

    await fireEvent.press(screen.getByLabelText('Ajustar para Juan Pérez'));
    await settle();
    const day = (await repos.routines.getById(routineId))!.days[0]!;
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/rutina/dia/[dayId]',
      params: { dayId: day.id },
    });
    expect(adjustStore.getActive()?.displayName).toBe('Juan Pérez');
    expect(adjustStore.getOverride()).not.toBe(repos);
    await act(async () => adjustStore.end());
  });

  it('summarizes the adjustment in orange and sends one POST per distinct program', async () => {
    const assign = okAssign();
    const { repos, routineId, client } = await setup(assign);
    await adjustJuan(repos, routineId);
    await renderWith(repos, <AssignReview />, client);
    await screen.findByText('Sentadilla 105 kg · 1 ajuste');
    expect(screen.getAllByText('Igual al programa')).toHaveLength(1);

    await fireEvent.press(screen.getByText('Asignar a 2 alumnos'));
    await settle();
    expect(assign).toHaveBeenCalledTimes(2);
    const calls = assign.mock.calls as unknown as [
      {
        studentIds: string[];
        program: { weeks: { days: { exercises: { plannedSets: { weightKg?: number }[] }[] }[] }[] };
      },
    ][];
    const byStudent = Object.fromEntries(calls.map(([r]) => [r.studentIds.join(','), r.program]));
    expect(byStudent.u1?.weeks[0]?.days[0]?.exercises[0]?.plannedSets[0]?.weightKg).toBe(105);
    expect(byStudent.u2?.weeks[0]?.days[0]?.exercises[0]?.plannedSets[0]?.weightKg).toBe(100);
    await screen.findByText('Asignado');
    // The coach's own routine never changed.
    const own = (await repos.routines.getById(routineId))!.days[0]!.exercises[0]!;
    expect(own.plannedSets[0]?.weightKg).toBe(100);
  });

  it('keeps going from the ones left when a later call fails', async () => {
    const assign = jest
      .fn<() => Promise<unknown>>()
      .mockResolvedValueOnce({ ok: true, value: { assignments: [] } })
      .mockResolvedValueOnce({ ok: false, reason: 'offline' })
      .mockResolvedValue({ ok: true, value: { assignments: [] } });
    const { repos, routineId, client } = await setup(assign as never);
    await adjustJuan(repos, routineId);
    await renderWith(repos, <AssignReview />, client);
    await screen.findByText('Asignar a 2 alumnos');
    await fireEvent.press(screen.getByText('Asignar a 2 alumnos'));
    await settle();
    expect(screen.getByText(/Se asignó a Juan\. Falta Tomás: Sin señal/)).toBeTruthy();
    // Only Tomás is left to send.
    expect(screen.getByText('Asignar a 1 alumno')).toBeTruthy();
    await fireEvent.press(screen.getByText('Asignar a 1 alumno'));
    await settle();
    expect(assign).toHaveBeenCalledTimes(3);
    await screen.findByText('Asignado');
    expect(screen.getByText(/asignado a Juan y Tomás/)).toBeTruthy();
  });

  it('offers the start week from the weeks of the routine', async () => {
    const assign = okAssign();
    const { repos, routineId, client } = await setup(assign);
    // A second week with the second day.
    const snapshot = await repos.backup.snapshot();
    const [first, second] = snapshot.routineDays.filter((d) => d.routineId === routineId);
    const week1 = snapshot.routineWeeks!.find((w) => w.routineId === routineId)!;
    const week2 = { id: 'week-2', routineId, order: 1 };
    await repos.backup.restore({
      ...snapshot,
      routineWeeks: [...snapshot.routineWeeks!, week2],
      routineDays: snapshot.routineDays.map((d) =>
        d.id === second!.id
          ? { ...d, weekId: week2.id }
          : d.id === first!.id
            ? { ...d, weekId: week1.id }
            : d,
      ),
    });
    await renderWith(repos, <AssignReview />, client);
    await screen.findByText('Empieza en la semana');
    expect(screen.getByText('Fuerza 4 días · 2 semanas')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Semana 2'));
    await fireEvent.press(screen.getByText('Asignar a 2 alumnos'));
    await settle();
    const request = (
      assign.mock.calls[0] as unknown as [{ startWeek: number; program: { weeks: unknown[] } }]
    )[0];
    expect(request.startWeek).toBe(1);
    expect(request.program.weeks).toHaveLength(2);
  });

  it('hides the weeks when the routine has one', async () => {
    const { repos, client } = await setup(okAssign());
    await renderWith(repos, <AssignReview />, client);
    await screen.findByText('Asignar a 2 alumnos');
    expect(screen.queryByText('Empieza en la semana')).toBeNull();
  });
});

describe('Armar día for a student', () => {
  it('names the student, dots what differs and shows the program plan', async () => {
    const repos = createInMemoryRepositories();
    const routineId = await makeRoutine(repos, 'Fuerza 4 días');
    await adjustJuan(repos, routineId);
    const base = (await buildProgramDoc(repos, routineId))!;
    await act(async () => {
      await adjustStore.begin(repos, {
        userId: 'u1',
        displayName: 'Juan Pérez',
        routineId,
        base,
      });
    });
    const copy = adjustStore.getOverride()!;
    const days = (await copy.routines.getById(routineId))!.days;
    routeParams.current = { dayId: days[0]!.id };
    await renderWith(repos, <DayScreen />);
    await screen.findByText('Ajustar para Juan Pérez');
    expect(screen.getByText('3 × 5 · 105 kg')).toBeTruthy();
    expect(screen.getByText('plan: 3 × 5 · 100 kg')).toBeTruthy();
    expect(screen.getAllByTestId('adjusted-dot', { includeHiddenElements: true })).toHaveLength(1);
    // The other day is the program's own: no dot.
    await fireEvent.press(screen.getByRole('button', { name: 'Día 2' }));
    expect(router.setParams).toHaveBeenCalledWith({ dayId: days[1]!.id });
    await fireEvent.press(screen.getByText('Listo'));
    expect(router.back).toHaveBeenCalled();
  });
});

describe('Exercise sheet for a student', () => {
  it('sets the load of the copy, keeps it when the series change, and leaves the coach plan alone', async () => {
    const repos = createInMemoryRepositories();
    const routineId = await makeRoutine(repos, 'Fuerza 4 días');
    const base = (await buildProgramDoc(repos, routineId))!;
    await act(async () => {
      await adjustStore.begin(repos, { userId: 'u1', displayName: 'Juan Pérez', routineId, base });
    });
    const copy = adjustStore.getOverride()!;
    const day = (await copy.routines.getById(routineId))!.days[0]!;
    const planned = day.exercises[0]!;
    routeParams.current = { plannedId: planned.id, dayId: day.id };
    await renderWith(repos, <EditPlannedExerciseSheet />);
    const field = await screen.findByLabelText('Peso para Juan Pérez, en kg');
    await fireEvent.changeText(field, '112,5');
    await fireEvent(field, 'blur');
    await settle();
    const weights = async () =>
      (await copy.routines.getDay(day.id))!.exercises[0]!.plannedSets.map((s) => s.weightKg);
    expect(await weights()).toEqual([112.5, 112.5, 112.5]);

    await fireEvent.press(screen.getByLabelText('Una serie más'));
    await settle();
    expect(await weights()).toEqual([112.5, 112.5, 112.5, 112.5]);

    const own = (await repos.routines.getDay(day.id))!.exercises[0]!;
    expect(own.plannedSets.map((s) => s.weightKg)).toEqual([100, 100, 100]);
    await act(async () => adjustStore.end());
  });
});
