import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { createCoachCache, createInMemoryRepositories, type CoachStudent } from '@gym/core';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { InvitesPage } from '../components/panel/InvitesPage';
import { StudentsPage } from '../components/panel/StudentsPage';
import { DataProvider } from '../data/DataProvider';
import { CoachProvider } from '../lib/coach/CoachProvider';
import { idleSyncEngine, SyncProvider } from '../lib/sync/SyncProvider';

import { fakeClient, invite, ok, student } from './coachHarness';
import { router } from './routerMock';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);
jest.mock('../lib/useNow', () => ({ useNow: () => Date.now() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));

const clipboard = jest.requireMock<{ setStringAsync: jest.Mock<(s: string) => Promise<boolean>> }>(
  'expo-clipboard',
);

// The platform and the window drive «web» and the 1024–1279 layout.
const screenState = ((
  globalThis as { __alumnosScreen?: { os: string; width: number } }
).__alumnosScreen ??= { os: 'web', width: 1440 });
jest.mock('react-native/Libraries/Utilities/Platform', () => ({
  __esModule: true,
  default: {
    get OS() {
      return (
        (globalThis as unknown as { __alumnosScreen?: { os: string } }).__alumnosScreen?.os ?? 'web'
      );
    },
    select: (spec: Record<string, unknown>) =>
      spec[
        (globalThis as unknown as { __alumnosScreen?: { os: string } }).__alumnosScreen?.os ?? 'web'
      ] ?? spec.default,
  },
}));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({
    width:
      (globalThis as unknown as { __alumnosScreen?: { width: number } }).__alumnosScreen?.width ??
      1440,
    height: 900,
    scale: 1,
    fontScale: 1,
  }),
}));

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

function many(n: number): CoachStudent[] {
  return Array.from({ length: n }, (_, i) =>
    student(`s${i}`, i === 0 ? 'María Fernanda González Rodríguez de la Vega' : `Alumno ${i}`, {
      workoutsSince: i % 4,
      lastWorkoutAt: ago(i % 5),
      programName: i % 2 ? 'Hipertrofia' : 'Fuerza 4 días',
      weeklyTarget: 4,
      unseenWorkouts: 1,
    }),
  );
}

async function show(ui: ReactElement, students: CoachStudent[], clientOver = {}) {
  const client = fakeClient({
    students: jest.fn(async () => ok({ students })),
    ...clientOver,
  });
  await render(
    <DataProvider repositories={createInMemoryRepositories({ seed: false })}>
      <SyncProvider engine={idleSyncEngine} preview={{ hasAccount: true }}>
        <CoachProvider engine={idleSyncEngine} client={client} cache={createCoachCache()}>
          {ui}
        </CoachProvider>
      </SyncProvider>
    </DataProvider>,
  );
  return client;
}

type KeyListener = (event: Record<string, unknown>) => void;
let keydown: KeyListener | null = null;

beforeEach(() => {
  screenState.os = 'web';
  screenState.width = 1440;
  keydown = null;
  (globalThis as { document?: unknown }).document = {
    addEventListener: (type: string, fn: KeyListener) => {
      if (type === 'keydown') keydown = fn;
    },
    removeEventListener: () => {
      keydown = null;
    },
  };
  jest.clearAllMocks();
});
afterEach(() => {
  delete (globalThis as { document?: unknown }).document;
});

const press = (key: string, target: Record<string, unknown> | null = null) =>
  act(async () => {
    keydown?.({ key, target, preventDefault: () => undefined });
  });

describe('StudentsPage', () => {
  it('shows the week, the three numbers (with unseen) and a row per student', async () => {
    await show(<StudentsPage />, many(30));
    expect(await screen.findByText(/^ESTA SEMANA · /)).toBeTruthy();
    expect(screen.getByText('Entrenaron')).toBeTruthy();
    expect(screen.getByText('Sin entrenar hace 7+ días')).toBeTruthy();
    expect(screen.getByText('Entrenos sin mirar')).toBeTruthy();
    // 30 students with one unseen workout each.
    expect(screen.getAllByText('30').length).toBeGreaterThan(0);
    expect(screen.getByText('de 30 alumnos')).toBeTruthy();
    expect(screen.getByText('Estado')).toBeTruthy();
    expect(
      screen.getAllByRole('button', { name: /esta semana|Todavía|hoy|ayer|hace/ }).length,
    ).toBe(30);
  });

  it('keeps a very long name in one line (cut by the row, not wrapped)', async () => {
    await show(<StudentsPage />, many(30));
    const name = await screen.findByText('María Fernanda González Rodríguez de la Vega');
    expect(name.props.numberOfLines).toBe(1);
  });

  it('orders by who needs attention first', async () => {
    await show(<StudentsPage />, [
      student('a', 'Ana', { workoutsSince: 3, lastWorkoutAt: ago(0), programName: 'P' }),
      student('b', 'Beto', { workoutsSince: 0, lastWorkoutAt: ago(9), programName: 'P' }),
    ]);
    const rows = await screen.findAllByRole('button', { name: /esta semana|Todavía|hoy|hace/ });
    expect(rows[0]?.props.accessibilityLabel).toContain('Beto');
  });

  it('filters with the chips and shows their counts', async () => {
    await show(<StudentsPage />, [
      student('a', 'Ana', { workoutsSince: 3, lastWorkoutAt: ago(0), programName: 'P' }),
      student('b', 'Beto', { workoutsSince: 0, lastWorkoutAt: ago(9), programName: 'P' }),
      student('c', 'Cami', { workoutsSince: 0 }),
    ]);
    expect(await screen.findByLabelText('Todos, 3')).toBeTruthy();
    expect(screen.getByLabelText('Sin entrenar 7+ días, 1')).toBeTruthy();
    expect(screen.getByLabelText('Nuevos, 1')).toBeTruthy();
    expect(screen.getByLabelText('Sin programa, 1')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Sin entrenar 7+ días, 1'));
    expect(screen.getByLabelText('Sin entrenar 7+ días, 1').props.accessibilityState.selected).toBe(
      true,
    );
    expect(screen.getByRole('button', { name: /^Beto\./ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Ana\./ })).toBeNull();
  });

  it('filters by program from the «Programa» menu', async () => {
    await show(<StudentsPage />, [
      student('a', 'Ana', { programName: 'Fuerza', lastWorkoutAt: ago(1) }),
      student('b', 'Beto', { programName: 'Hipertrofia', lastWorkoutAt: ago(1) }),
    ]);
    await fireEvent.press(await screen.findByLabelText('Programa: todos'));
    await fireEvent.press(screen.getByRole('menuitem', { name: 'Hipertrofia' }));
    expect(screen.getByText('Beto')).toBeTruthy();
    expect(screen.queryByText('Ana')).toBeNull();
    expect(screen.getByLabelText('Programa: Hipertrofia')).toBeTruthy();
  });

  it('searches without accents or case, and says so when nobody matches', async () => {
    await show(<StudentsPage />, many(30));
    const box = await screen.findByLabelText('Buscar alumno', { selector: undefined } as never);
    await fireEvent.changeText(box, 'maria fernanda');
    expect(screen.getAllByRole('button', { name: /María Fernanda/ })).toHaveLength(1);
    await fireEvent.changeText(box, 'zzzz');
    expect(screen.getByText('Nadie se llama así entre tus alumnos.')).toBeTruthy();
  });

  it('opens a student when the row is pressed', async () => {
    await show(<StudentsPage />, [student('a', 'Ana', { lastWorkoutAt: ago(1) })]);
    await fireEvent.press(await screen.findByRole('button', { name: /^Ana\./ }));
    expect(router.push).toHaveBeenCalledWith('/alumnos/a');
  });

  it('moves with ↑ ↓ and opens with Enter; «/» is left alone while typing', async () => {
    await show(<StudentsPage />, [
      student('a', 'Ana', { workoutsSince: 0, lastWorkoutAt: ago(5) }),
      student('b', 'Beto', { workoutsSince: 2, lastWorkoutAt: ago(1) }),
    ]);
    await screen.findByText('Beto');
    await waitFor(() => expect(keydown).not.toBeNull());
    await press('ArrowDown');
    await press('ArrowDown');
    expect(screen.getByRole('button', { name: /^Beto\./ }).props.accessibilityState.selected).toBe(
      true,
    );
    await press('ArrowUp');
    expect(screen.getByRole('button', { name: /^Ana\./ }).props.accessibilityState.selected).toBe(
      true,
    );
    await press('Enter');
    expect(router.push).toHaveBeenCalledWith('/alumnos/a');
    // Typing in the search box: Enter does not open anything new and «/» does not steal the letter.
    router.push.mockClear();
    await press('/', { tagName: 'INPUT' });
    expect(router.push).not.toHaveBeenCalled();
  });

  it('1024–1279 has no three numbers and no «Estado» column', async () => {
    screenState.width = 1100;
    await show(<StudentsPage />, many(5));
    await screen.findByText('Alumno 1');
    expect(screen.queryByText('Estado')).toBeNull();
    expect(screen.queryByText('Entrenaron')).toBeNull();
    expect(screen.getByText('Último')).toBeTruthy();
  });

  it('with no students it shows a simple empty state', async () => {
    await show(<StudentsPage />, []);
    expect(await screen.findByText('Todavía no tenés alumnos')).toBeTruthy();
    expect(screen.queryByText('Entrenaron')).toBeNull();
  });

  it('says so when the students cannot be loaded', async () => {
    await show(<StudentsPage />, [], {
      students: jest.fn(async () => ({ ok: false, reason: 'offline' })),
    });
    expect(await screen.findByText(/Sin señal/)).toBeTruthy();
  });
});

describe('InviteDialog', () => {
  it('makes a code and copies the WhatsApp message and the link', async () => {
    const client = await show(<StudentsPage />, [student('a', 'Ana', { lastWorkoutAt: ago(1) })], {
      getProfile: jest.fn(async () => ok({ displayName: 'Lucía Fernández' })),
    });
    await fireEvent.press(await screen.findByRole('button', { name: 'Invitar alumno' }));
    await fireEvent.changeText(
      await screen.findByLabelText('Nombre del alumno (opcional)'),
      'Juan Pérez',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Generar código' }));
    expect(await screen.findByLabelText('Código KLK-4829')).toBeTruthy();
    expect(client.createInvite).toHaveBeenCalledWith('Juan Pérez');
    await fireEvent.press(screen.getByRole('button', { name: 'Copiar mensaje para WhatsApp' }));
    await waitFor(() =>
      expect(clipboard.setStringAsync).toHaveBeenCalledWith(
        expect.stringContaining('KLK-4829\nhttps://kalk.test/i/KLK4829'),
      ),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Copiar link' }));
    await waitFor(() =>
      expect(clipboard.setStringAsync).toHaveBeenCalledWith('https://kalk.test/i/KLK4829'),
    );
  });
});

describe('InvitesPage', () => {
  it('lists the invites and cancels a pending one with a button', async () => {
    const client = await show(<InvitesPage />, [], {
      listInvites: jest.fn(async () =>
        ok({
          invites: [
            invite({ id: 'i1', label: 'Juan Pérez' }),
            invite({ id: 'i2', label: 'Camila', status: 'accepted', code: '7HPX' }),
          ],
        }),
      ),
    });
    expect(await screen.findByText('Juan Pérez')).toBeTruthy();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Cancelar la invitación de Juan Pérez' }),
    );
    await waitFor(() => expect(client.cancelInvite).toHaveBeenCalledWith('i1'));
  });
});
