import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { createCoachCache, createInMemoryRepositories } from '@gym/core';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import RutinasScreen from '../app/(tabs)/rutinas';
import StudentProfileRoute from '../app/alumno/[studentId]/index';
import MyCoachesRoute from '../app/profe/mis-profes';
import {
  droppedCoaches,
  forgetCoach,
  pendingNotice,
  reconcileCoaches,
  rememberCoach,
} from '../lib/coach/cutNotice';
import { fail, fakeClient, link, ok, renderCoach, student } from './coachHarness';
import { router, routeParams } from './routerMock';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);
jest.mock('../lib/account/kv', () => {
  const memory = new Map<string, string>();
  return {
    kv: {
      get: async (k: string) => memory.get(k) ?? null,
      set: async (k: string, v: string) => void memory.set(k, v),
      remove: async (k: string) => void memory.delete(k),
      __clear: () => memory.clear(),
    },
  };
});
// The cut confirmations are the native Alert (S12 §3, P9). `confirm` answers it and records what was asked.
const confirm = jest.fn<
  (o: {
    title: string;
    message?: string;
    destructive: boolean;
    confirmLabel: string;
  }) => Promise<boolean>
>(async () => true);
const alertSpy = jest.spyOn(Alert, 'alert');
function installAlert() {
  alertSpy.mockImplementation((title, message, buttons) => {
    const destructive = buttons?.find((b) => b.style === 'destructive');
    const cancel = buttons?.find((b) => b.style === 'cancel');
    expect(cancel?.text).toBe('Cancelar');
    void confirm({
      title: title ?? '',
      ...(message ? { message } : {}),
      destructive: destructive !== undefined,
      confirmLabel: destructive?.text ?? '',
    }).then((yes) => (yes ? destructive?.onPress?.() : cancel?.onPress?.()));
  });
}
const { kv } = jest.requireMock<{ kv: { __clear: () => void } }>('../lib/account/kv');

beforeEach(() => {
  jest.clearAllMocks();
  kv.__clear();
  routeParams.current = {};
  router.canGoBack.mockReturnValue(true);
  confirm.mockImplementation(async () => true);
  installAlert();
});

const lucia = link('c1', 'Lucía Fernández');
const martin = link('c2', 'Martín Gómez');

describe('Mis profes · Dejar', () => {
  it('asks first, cuts the link and reloads the list', async () => {
    const asStudent = [lucia, martin];
    const client = fakeClient({
      listLinks: jest.fn(async () => ok({ asCoach: [], asStudent: [...asStudent] })),
      cutLink: jest.fn(async () => {
        asStudent.shift();
        return ok(undefined);
      }),
    });
    await renderCoach(<MyCoachesRoute />, { client });
    await fireEvent.press(await screen.findByRole('button', { name: 'Dejar a Lucía Fernández' }));
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '¿Dejar de entrenar con Lucía?',
        destructive: true,
        confirmLabel: 'Dejar de entrenar',
      }),
    );
    await waitFor(() => expect(client.cutLink).toHaveBeenCalledWith('c1'));
    await waitFor(() => expect(screen.queryByText('Lucía Fernández')).toBeNull());
    expect(screen.getByText('Martín Gómez')).toBeTruthy();
  });

  it('does nothing when the person cancels', async () => {
    confirm.mockImplementation(async () => false);
    const client = fakeClient({
      listLinks: jest.fn(async () => ok({ asCoach: [], asStudent: [lucia] })),
    });
    await renderCoach(<MyCoachesRoute />, { client });
    await fireEvent.press(await screen.findByRole('button', { name: 'Dejar a Lucía Fernández' }));
    expect(client.cutLink).not.toHaveBeenCalled();
  });

  it('without signal says so and keeps the coach (no fake success)', async () => {
    const client = fakeClient({
      listLinks: jest.fn(async () => ok({ asCoach: [], asStudent: [lucia] })),
      cutLink: jest.fn(() => fail('offline')),
    });
    await renderCoach(<MyCoachesRoute />, { client });
    await fireEvent.press(await screen.findByRole('button', { name: 'Dejar a Lucía Fernández' }));
    expect(await screen.findByText(/Sin señal: no pudimos dejar a este profe/)).toBeTruthy();
    expect(screen.getByText('Lucía Fernández')).toBeTruthy();
  });

  it('leaving on purpose never becomes a «dejó de ser tu profe» notice', async () => {
    await rememberCoach({ userId: 'c1', name: 'Lucía Fernández' });
    const asStudent = [lucia];
    const client = fakeClient({
      listLinks: jest.fn(async () => ok({ asCoach: [], asStudent: [...asStudent] })),
      cutLink: jest.fn(async () => {
        asStudent.length = 0;
        return ok(undefined);
      }),
    });
    await renderCoach(<MyCoachesRoute />, { client });
    await fireEvent.press(await screen.findByRole('button', { name: 'Dejar a Lucía Fernández' }));
    await waitFor(() => expect(client.cutLink).toHaveBeenCalled());
    await waitFor(async () => expect(await reconcileCoaches([])).toEqual([]));
  });
});

describe('the coach cut notice', () => {
  it('names only the coach that is gone when two coaches had the link', async () => {
    await rememberCoach({ userId: 'c1', name: 'Lucía Fernández' });
    await rememberCoach({ userId: 'c2', name: 'Martín Gómez' });
    expect(await reconcileCoaches([martin])).toEqual([{ userId: 'c1', name: 'Lucía Fernández' }]);
    // It stays until «OK», also after the next look at the list.
    expect(await reconcileCoaches([martin])).toEqual([{ userId: 'c1', name: 'Lucía Fernández' }]);
    expect(droppedCoaches([{ userId: 'c1', name: 'a' }], [])).toHaveLength(1);
    await forgetCoach('c2');
  });

  it('shows once in Rutinas, with the program that is now theirs, and goes away with OK', async () => {
    await rememberCoach({ userId: 'c1', name: 'Lucía Fernández' });
    const client = fakeClient({
      listLinks: jest.fn(async () => ok({ asCoach: [], asStudent: [] })),
    });
    const setup = async (repos: ReturnType<typeof createInMemoryRepositories>) => {
      const r = await repos.routines.create({ name: 'Fuerza 4 días' });
      const snapshot = await repos.backup.snapshot();
      await repos.backup.restore({
        ...snapshot,
        routines: snapshot.routines.map((x) =>
          x.id === r.id ? { ...x, authorName: 'Lucía Fernández' } : x,
        ),
      });
    };
    await renderCoach(<RutinasScreen />, { client, setup });
    expect(
      await screen.findByText(
        /Lucía Fernández dejó de ser tu profe\. «Fuerza 4 días» ahora es tuya/,
      ),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'OK' }));
    expect(screen.queryByText(/dejó de ser tu profe/)).toBeNull();
    expect(await pendingNotice()).toEqual([]);
  });

  it('with no signal it decides nothing from an old list', async () => {
    await rememberCoach({ userId: 'c1', name: 'Lucía Fernández' });
    const cache = createCoachCache();
    await cache.load('links', () => ok({ asCoach: [], asStudent: [] }));
    const client = fakeClient({ listLinks: jest.fn(() => fail('offline')) });
    await renderCoach(<RutinasScreen />, { client, cache });
    await waitFor(() => expect(client.listLinks).toHaveBeenCalled());
    expect(screen.queryByText(/dejó de ser tu profe/)).toBeNull();
    expect(await pendingNotice()).toEqual([]);
  });
});

describe('Ficha · Quitar alumno', () => {
  async function renderProfile(over: Parameters<typeof fakeClient>[0] = {}) {
    routeParams.current = { studentId: 'a' };
    const cache = createCoachCache();
    await cache.load('routines:a', () => ok({ routines: [] }));
    const client = fakeClient({
      students: jest.fn(async () => ok({ students: [student('a', 'Juan Pérez')] })),
      ...over,
    });
    await renderCoach(<StudentProfileRoute />, { client, cache });
    return { client, cache };
  }

  it('confirms, cuts the link, forgets the student and goes back', async () => {
    const { client, cache } = await renderProfile();
    await fireEvent.press(await screen.findByRole('button', { name: 'Más opciones' }));
    await fireEvent.press(await screen.findByText('Quitar alumno'));
    await waitFor(() => expect(client.cutLink).toHaveBeenCalledWith('l-a'));
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '¿Quitar a Juan Pérez?',
        confirmLabel: 'Quitar',
        destructive: true,
      }),
    );
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(cache.peek('routines:a')).toBeNull();
  });

  it('without signal says so and stays on the profile', async () => {
    const { cache } = await renderProfile({ cutLink: jest.fn(() => fail('offline')) });
    await fireEvent.press(await screen.findByRole('button', { name: 'Más opciones' }));
    await fireEvent.press(await screen.findByText('Quitar alumno'));
    expect(await screen.findByText(/Sin señal: no pudimos quitar a Juan/)).toBeTruthy();
    expect(router.back).not.toHaveBeenCalled();
    expect(cache.peek('routines:a')).not.toBeNull();
  });

  it('a student that is already gone (the other side cut first) is a clean 404, not an error', async () => {
    routeParams.current = { studentId: 'a' };
    const client = fakeClient({ students: jest.fn(async () => ok({ students: [] })) });
    await renderCoach(<StudentProfileRoute />, { client });
    expect(await screen.findByText('Este alumno ya no está en tu lista.')).toBeTruthy();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Volver' })[0]!);
    expect(router.back).toHaveBeenCalled();
  });
});
