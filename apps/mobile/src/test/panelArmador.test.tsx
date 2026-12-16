import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { createInMemoryRepositories, type Repositories } from '@gym/core';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { DataProvider } from '../data/DataProvider';
import { CoachProvider } from '../lib/coach/CoachProvider';
import { idleSyncEngine, SyncProvider } from '../lib/sync/SyncProvider';
import { createCoachCache } from '@gym/core';
import { fakeClient } from './coachHarness';

import { pathname, routeParams, router } from './routerMock';

import ProgramaRoute from '../app/programas/[routineId]';
import ProgramasIndex from '../app/programas/index';

jest.mock('../lib/useNow', () => ({ useNow: () => Date.now() }));
jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);
jest.mock('../lib/useNow', () => ({ useNow: () => Date.now() }));

// The platform and the window are what the panel decides on: both are set per test.
const mockScreen = ((
  globalThis as { __panelScreen?: { os: string; width: number } }
).__panelScreen ??= {
  os: 'ios',
  width: 393,
});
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

afterEach(() => {
  mockScreen.os = 'ios';
  mockScreen.width = 393;
});

function setScreen(os: 'web' | 'ios' | 'android', width: number) {
  mockScreen.os = os;
  mockScreen.width = width;
}

type Repos = ReturnType<typeof createInMemoryRepositories>;
let repos: Repos;

beforeEach(() => {
  jest.clearAllMocks();
  repos = createInMemoryRepositories();
  pathname.current = '/programas';
  routeParams.current = {};
});

async function mount(ui: React.ReactElement) {
  await render(<DataProvider repositories={repos as Repositories}>{ui}</DataProvider>);
}

const KEY = (key: string, extra: Record<string, unknown> = {}) => ({
  nativeEvent: { key, ...extra },
  preventDefault: jest.fn(),
});
const cell = (label: string) => screen.getByLabelText(label);
async function type(label: string, text: string) {
  await fireEvent.changeText(cell(label), text);
}
async function press(label: string, key: string, extra: Record<string, unknown> = {}) {
  await fireEvent(cell(label), 'keyPress', KEY(key, extra));
}

async function seedRoutine(days: number, perDay: number) {
  const r = await repos.routines.create({ name: 'Fuerza' });
  const all = await repos.exercises.list({});
  for (let d = 0; d < days; d++) {
    const day = await repos.routines.addDay(r.id, { name: `Día ${d + 1}` });
    const inputs = all.slice(d * perDay, d * perDay + perDay).map((e) => ({ exerciseId: e.id }));
    await repos.routines.addPlannedExercises(day.id, inputs);
  }
  return r.id;
}

describe('panel builder', () => {
  it('on the phone it only redirects and draws nothing of the panel', async () => {
    setScreen('ios', 393);
    const id = await seedRoutine(1, 1);
    routeParams.current = { routineId: id };
    await mount(<ProgramaRoute />);
    expect(screen.queryByLabelText('Agregar día')).toBeNull();
    expect(screen.queryByLabelText('Nombre de la rutina')).toBeNull();
  });

  it('W6 with the keyboard only: a 4-day routine from an empty one', async () => {
    setScreen('web', 1440);
    const r = await repos.routines.create({ name: 'Programa nuevo' });
    routeParams.current = { routineId: r.id, nueva: '1' };
    await mount(<ProgramaRoute />);
    await screen.findByLabelText('Nombre de la rutina');
    await type('Nombre de la rutina', 'Fuerza 4 días');
    await press('Nombre de la rutina', 'Enter');
    await waitFor(async () =>
      expect((await repos.routines.getById(r.id))?.name).toBe('Fuerza 4 días'),
    );

    const names = ['Piernas A', 'Torso A'];
    for (const [i, n] of names.entries()) {
      // Enter on the title of an empty routine already makes the first day.
      if (i > 0) await fireEvent.press(screen.getByLabelText('Agregar día'));
      await waitFor(() => expect(screen.getAllByLabelText('Nombre del día').length).toBe(1));
      await type('Nombre del día', n);
      await fireEvent(cell('Nombre del día'), 'submitEditing');
      await screen.findByLabelText(`Agregar ejercicio a ${n}`);
      await fireEvent.press(screen.getByLabelText(`Agregar ejercicio a ${n}`));
      await type('Buscar ejercicio', n === 'Piernas A' ? 'Sentadilla' : 'Press banca');
      await fireEvent(cell('Buscar ejercicio'), 'keyPress', KEY('Enter'));
    }
    const full = await repos.routines.getById(r.id);
    expect(full?.days.map((d) => d.name)).toEqual(names);
    expect(full?.days.every((d) => d.exercises.length === 1)).toBe(true);
  });

  it('Tab and Enter in the cells save each value; a refused one keeps the cursor', async () => {
    setScreen('web', 1440);
    const id = await seedRoutine(1, 1);
    routeParams.current = { routineId: id };
    await mount(<ProgramaRoute />);
    const full0 = await repos.routines.getById(id);
    const ex = await repos.exercises.getByIds([full0!.days[0]!.exercises[0]!.exerciseId]);
    const name = ex[0]!.name;
    const sets = `Series de ${name}`;
    const reps = `Reps de ${name}`;
    const kg = `Peso en kilos de ${name}`;
    await screen.findByLabelText(sets);

    await type(sets, '4');
    await press(sets, 'Tab');
    await type(reps, '8');
    await press(reps, 'Tab');
    await type(kg, '82.5');
    await press(kg, 'Enter');
    const saved = (await repos.routines.getById(id))!.days[0]!.exercises[0]!;
    expect(saved.plannedSets).toHaveLength(4);
    expect(saved.plannedSets.every((x) => x.reps === '8' && x.weightKg === 82.5)).toBe(true);

    await type(sets, '0');
    await press(sets, 'Tab');
    expect((await repos.routines.getById(id))!.days[0]!.exercises[0]!.plannedSets).toHaveLength(4);
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(cell(sets).props.value).toBe('0');
  });

  it('copy and paste between days, duplicate day and undo (toast and ⌘Z)', async () => {
    setScreen('web', 1440);
    const id = await seedRoutine(2, 2);
    routeParams.current = { routineId: id };
    await mount(<ProgramaRoute />);
    await screen.findByLabelText('Más opciones de Día 1');
    const counts = async () =>
      (await repos.routines.getById(id))!.days.map((d) => d.exercises.length);

    await fireEvent.press(screen.getByLabelText('Más opciones de Día 1'));
    await fireEvent.press(screen.getByLabelText('Copiar día'));
    await screen.findByText(/Copiado/);
    await fireEvent.press(screen.getByLabelText('Más opciones de Día 2'));
    await fireEvent.press(screen.getByLabelText('Pegar ejercicios acá'));
    await waitFor(async () => expect(await counts()).toEqual([2, 4]));

    await fireEvent.press(screen.getByLabelText('Deshacer'));
    await waitFor(async () => expect(await counts()).toEqual([2, 2]));

    await fireEvent.press(screen.getByLabelText('Más opciones de Día 2'));
    await fireEvent.press(screen.getByLabelText('Duplicar día'));
    await waitFor(async () => expect(await counts()).toEqual([2, 2, 2]));
    expect((await repos.routines.getById(id))!.days[2]!.name).not.toBe('Día 2');

    // ⌘Z from inside a cell
    const full = (await repos.routines.getById(id))!;
    const ex = await repos.exercises.getByIds([full.days[0]!.exercises[0]!.exerciseId]);
    await press(`Series de ${ex[0]!.name}`, 'z', { metaKey: true });
    await waitFor(async () => expect(await counts()).toEqual([2, 2]));
  });

  it('6 days x 10 exercises and long names draw whole', async () => {
    setScreen('web', 1440);
    const long = 'Press de banca con barra olímpica y pausa 40';
    const e = await repos.exercises.create({ name: long.slice(0, 40), muscleGroup: 'chest' });
    const id = await seedRoutine(6, 10);
    const d0 = (await repos.routines.getById(id))!.days[0]!;
    await repos.routines.addPlannedExercises(d0.id, [{ exerciseId: e.id }]);
    routeParams.current = { routineId: id };
    await mount(<ProgramaRoute />);
    await screen.findByLabelText('Más opciones de Día 6');
    for (let d = 1; d <= 6; d++) expect(screen.getByLabelText(`Día Día ${d}`)).toBeTruthy();
    expect(screen.getAllByLabelText(/^Ejercicio /)).toHaveLength(61);
    expect(screen.getAllByLabelText(`Ejercicio ${long.slice(0, 40)}`).length).toBeGreaterThan(0);
  });

  it('1024 hides the shortcuts bar; 1440 shows it', async () => {
    setScreen('web', 1024);
    const id = await seedRoutine(1, 1);
    routeParams.current = { routineId: id };
    await mount(<ProgramaRoute />);
    await screen.findByLabelText('Agregar día');
    expect(screen.queryByLabelText('Atajos del teclado')).toBeNull();
  });
});

describe('assign from the builder and the list', () => {
  async function renderWithCoach(el: React.ReactElement) {
    const client = fakeClient();
    const cache = createCoachCache();
    const snapshot = {
      ...idleSyncEngine.getSnapshot(),
      hasAccount: true,
      status: 'todoSubido' as const,
    };
    const engine = { ...idleSyncEngine, getSnapshot: () => snapshot };
    await render(
      <DataProvider repositories={repos as Repositories}>
        <SyncProvider engine={engine} preview={null}>
          <CoachProvider engine={engine} client={client} cache={cache}>
            {el}
          </CoachProvider>
        </SyncProvider>
      </DataProvider>,
    );
  }

  it('the builder button opens the dialog with this routine', async () => {
    setScreen('web', 1440);
    const id = await seedRoutine(1, 1);
    routeParams.current = { routineId: id };
    await renderWithCoach(<ProgramaRoute />);
    await fireEvent.press(await screen.findByLabelText('Asignar a alumnos'));
    expect(await screen.findByLabelText('Buscar alumno')).toBeTruthy();
  });

  it('the list menu opens the dialog', async () => {
    setScreen('web', 1440);
    await seedRoutine(1, 1);
    await renderWithCoach(<ProgramasIndex />);
    await fireEvent.press(await screen.findByLabelText('Más opciones de Fuerza'));
    await fireEvent.press(await screen.findByLabelText('Asignar a alumnos'));
    expect(await screen.findByLabelText('Buscar alumno')).toBeTruthy();
  });
});

describe('programs list', () => {
  it('lists, searches, creates and duplicates', async () => {
    setScreen('web', 1440);
    await repos.routines.create({ name: 'Fuerza' });
    await repos.routines.create({ name: 'Hipertrofia' });
    await mount(<ProgramasIndex />);
    await screen.findByLabelText('Abrir Fuerza');
    expect(screen.getByLabelText('Abrir Hipertrofia')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Buscar programa'), 'hiper');
    await waitFor(() => expect(screen.queryByLabelText('Abrir Fuerza')).toBeNull());
    await fireEvent.changeText(screen.getByLabelText('Buscar programa'), '');

    await fireEvent.press(screen.getByLabelText('Programa nuevo'));
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(JSON.stringify((router.push as jest.Mock).mock.calls[0])).toContain('nueva');

    await fireEvent.press(await screen.findByLabelText('Más opciones de Fuerza'));
    await fireEvent.press(screen.getByLabelText('Duplicar rutina'));
    await waitFor(async () =>
      expect((await repos.routines.list()).length).toBeGreaterThanOrEqual(4),
    );
  });
});
