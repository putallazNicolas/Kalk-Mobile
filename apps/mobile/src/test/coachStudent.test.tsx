import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { createDomainServices, createInMemoryRepositories, type Repositories } from '@gym/core';
import { fireEvent, screen } from '@testing-library/react-native';

import HoyScreen from '../app/(tabs)/index';
import RutinasScreen from '../app/(tabs)/rutinas';
import WorkoutScreen from '../app/entrenando/[workoutId]';
import RoutineScreen from '../app/rutina/[routineId]';
import { ConfirmHost } from '../components/ConfirmDialog';

import { assignedBy, makeRoutine, renderWith, settle } from './assignHarness';
import { router, routeParams } from './routerMock';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);
// Jest has no layout: the card's «more» button never measures, so a test button opens the menu.
jest.mock('../components/RoutineCard', () => {
  const actual = jest.requireActual<typeof import('../components/RoutineCard')>(
    '../components/RoutineCard',
  );
  const { Pressable } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    RoutineCard: (props: Parameters<typeof actual.RoutineCard>[0]) => (
      <>
        <actual.RoutineCard {...props} />
        <Pressable
          accessibilityLabel={`Menú de ${props.name}`}
          onPress={() => props.onMenu({ x: 300, y: 100, width: 44, height: 44 })}
        />
      </>
    ),
  };
});
jest.mock('../components/workout/RestTimerBar', () => ({ RestTimerBar: () => null }));
jest.mock('../lib/useNow', () => ({ useNow: () => Date.now() }));

const LUCIA = { id: 'coach-1', name: 'Lucía Fernández' };
const MARTIN = { id: 'coach-2', name: 'Martín Gómez' };

/** Two coaches' programs plus one of the student's own. */
async function twoCoaches(): Promise<{
  repos: Repositories;
  lucia: string;
  martin: string;
  own: string;
}> {
  const repos = createInMemoryRepositories();
  const lucia = await makeRoutine(repos, 'Fuerza 4 días');
  const martin = await makeRoutine(repos, 'Movilidad', 1);
  const own = await makeRoutine(repos, 'Mi rutina de verano', 3);
  await assignedBy(repos, LUCIA, lucia);
  await assignedBy(repos, MARTIN, martin);
  return { repos, lucia, martin, own };
}

beforeEach(() => {
  router.push.mockClear();
  router.replace.mockClear();
});

describe('Rutinas with programs of coaches', () => {
  it('groups them first with a badge per coach, and the student own below', async () => {
    const { repos } = await twoCoaches();
    await renderWith(repos, <RutinasScreen />);
    await screen.findByText('Fuerza 4 días');
    expect(screen.getByText('De tus profes')).toBeTruthy();
    expect(screen.getByText('Tuyas')).toBeTruthy();
    expect(screen.getByText('De Lucía Fernández')).toBeTruthy();
    expect(screen.getByText('De Martín Gómez')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Mi rutina de verano, 3 días$/ })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: /Fuerza 4 días, 2 días, de Lucía Fernández/ }),
    ).toBeTruthy();
  });

  it('shows no headings and no badges without a coach program', async () => {
    const repos = createInMemoryRepositories();
    await makeRoutine(repos, 'Mía');
    await renderWith(repos, <RutinasScreen />);
    await screen.findByText('Mía');
    expect(screen.queryByText('De tus profes')).toBeNull();
    expect(screen.queryByText('Tuyas')).toBeNull();
  });

  it('does not offer «Asignar a alumnos» without coachMode', async () => {
    const { repos } = await twoCoaches();
    await renderWith(repos, <RutinasScreen />);
    await screen.findByText('Fuerza 4 días');
    await fireEvent.press(screen.getByLabelText('Menú de Mi rutina de verano'));
    expect(screen.getByText('Archivar')).toBeTruthy();
    expect(screen.queryByText('Asignar a alumnos')).toBeNull();
  });

  it('offers «Asignar a alumnos» with coachMode on their own routines, never on a coach program', async () => {
    const { repos } = await twoCoaches();
    await repos.settings.update({ coachMode: true });
    await renderWith(repos, <RutinasScreen />);
    await screen.findByText('Fuerza 4 días');
    await fireEvent.press(screen.getByLabelText('Menú de Fuerza 4 días'));
    expect(screen.queryByText('Asignar a alumnos')).toBeNull();
    expect(screen.getByText('Duplicar como rutina mía')).toBeTruthy();
    expect(screen.queryByText('Eliminar')).toBeNull();
  });

  it('opens the assign sheet for a routine of their own', async () => {
    const { repos, own } = await twoCoaches();
    await repos.settings.update({ coachMode: true });
    await renderWith(repos, <RutinasScreen />);
    await screen.findByText('Fuerza 4 días');
    await fireEvent.press(screen.getByLabelText('Menú de Mi rutina de verano'));
    await fireEvent.press(screen.getByText('Asignar a alumnos'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/asignar/[routineId]',
      params: { routineId: own },
    });
  });
});

describe('the program of a coach, as the student sees it', () => {
  it('shows the badge and the notice, with «Editar programa» off and «Solo Lucía»', async () => {
    const { repos, lucia } = await twoCoaches();
    routeParams.current = { routineId: lucia };
    await renderWith(repos, <RoutineScreen />);
    await screen.findByText('Día 1', { exact: false });
    expect(screen.getByText('De Lucía Fernández')).toBeTruthy();
    expect(screen.getByText(/Este programa lo arma Lucía y no se edita/)).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Opciones del programa'));
    expect(screen.getByText('Solo Lucía')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Editar programa/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Duplicar como rutina mía' })).toBeEnabled();
  });

  it('duplicates it as an editable routine of their own, leaving the coach one alone', async () => {
    const { repos, lucia } = await twoCoaches();
    routeParams.current = { routineId: lucia };
    await renderWith(repos, <RoutineScreen />);
    await screen.findByText('Día 1', { exact: false });
    await fireEvent.press(screen.getByLabelText('Opciones del programa'));
    await fireEvent.press(screen.getByRole('button', { name: 'Duplicar como rutina mía' }));
    await settle();

    const all = await repos.routines.list();
    const copy = all.find((r) => r.name === 'Fuerza 4 días (copia)');
    expect(copy).toBeDefined();
    expect(copy?.readOnly).toBeUndefined();
    expect(all.find((r) => r.id === lucia)?.readOnly).toBe(true);
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/rutina/[routineId]',
      params: { routineId: copy?.id },
    });
  });
});

describe('Hoy: «Programa nuevo»', () => {
  it('shows a card per unstarted program, «Ver» opens it, «Empezar a usarlo» activates it', async () => {
    const { repos, lucia, martin } = await twoCoaches();
    await renderWith(repos, <HoyScreen />);
    await screen.findAllByText(/^Programa nuevo de /);
    expect(screen.getByText('Programa nuevo de Lucía')).toBeTruthy();
    expect(screen.getByText('Programa nuevo de Martín')).toBeTruthy();
    // V3: the card never talks about program weeks («SEMANA N/M» of the calendar is the header's).
    expect(screen.queryByText(/semana \d+ de|\d+ semanas|empieza en la semana/i)).toBeNull();

    await fireEvent.press(screen.getByLabelText('Ver Fuerza 4 días'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/rutina/[routineId]',
      params: { routineId: lucia },
    });

    await fireEvent.press(screen.getByLabelText('Empezar a usar Fuerza 4 días'));
    await settle();
    expect((await repos.routines.getActive())?.id).toBe(lucia);
    // The one in use leaves the card; the other coach's program is still new.
    expect(screen.queryByText('Programa nuevo de Lucía')).toBeNull();
    expect(screen.getByText('Programa nuevo de Martín')).toBeTruthy();
    expect(screen.getByLabelText('Ver Movilidad')).toBeTruthy();
    expect(martin).toBeTruthy();
  });

  it('shows nothing for the student own routines', async () => {
    const repos = createInMemoryRepositories();
    await makeRoutine(repos, 'Mía');
    await renderWith(repos, <HoyScreen />);
    await settle();
    expect(screen.queryByText(/^Programa nuevo de /)).toBeNull();
  });
});

describe('Entrenando with a coach program', () => {
  it('says «De Lucía» in the header and what she planned instead of the plan pill', async () => {
    const { repos, lucia } = await twoCoaches();
    const services = createDomainServices(repos);
    await repos.routines.setActive(lucia);
    const detail = await repos.routines.getById(lucia);
    const started = await services.startWorkoutFromDay(detail!.days[0]!.id);
    routeParams.current = { workoutId: started.id };
    await renderWith(
      repos,
      <>
        <WorkoutScreen />
        <ConfirmHost />
      </>,
    );
    await screen.findByText('Lucía: 3 × 5 · 100 kg');
    expect(screen.getByText('Entrenando · De Lucía')).toBeTruthy();
  });

  it('keeps the usual header and plan on a routine of their own', async () => {
    const { repos, own } = await twoCoaches();
    const services = createDomainServices(repos);
    const detail = await repos.routines.getById(own);
    const started = await services.startWorkoutFromDay(detail!.days[0]!.id);
    routeParams.current = { workoutId: started.id };
    await renderWith(repos, <WorkoutScreen />);
    await screen.findByText('Entrenando · Mi rutina de verano');
    expect(screen.queryByText(/Lucía:/)).toBeNull();
    expect(screen.getByText('3 × 5')).toBeTruthy();
  });
});
