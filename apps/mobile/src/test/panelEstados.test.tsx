import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { createCoachCache, createInMemoryRepositories } from '@gym/core';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Text } from 'react-native';
import { encode } from 'uqr';

import AlumnosScreen from '../app/(tabs)/alumnos';
import { PanelGate } from '../components/panel/PanelGate';
import { NoWorkoutsEmpty } from '../components/panel/PanelEmpty';
import { QrCode, qrPath } from '../components/panel/QrCode';
import { InviteDialog } from '../components/panel/InviteDialog';
import { ProfileComposer } from '../components/panel/ProfileComposer';
import { WebShell } from '../components/panel/WebShell';
import { DataProvider } from '../data/DataProvider';
import { SITE_URL } from '../lib/account/config';
import { CoachProvider, useCoach } from '../lib/coach/CoachProvider';
import { guardUnauthorized } from '../lib/coach/guardUnauthorized';
import { avatarInitials, displayLabel } from '../lib/panel/profileName';
import { clearSessionExpired } from '../lib/panel/sessionExpired';
import { idleSyncEngine, SyncProvider } from '../lib/sync/SyncProvider';

import { fail, fakeClient, ok } from './coachHarness';
import { pathname } from './routerMock';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);
jest.mock('expo-clipboard', () => ({ getStringAsync: jest.fn(async () => '') }));
jest.mock('../lib/useNow', () => ({ useNow: () => Date.now() }));
jest.mock('../lib/account/deviceId', () => ({ getDeviceId: async () => 'tab-1' }));
jest.mock('../lib/account/authClient', () => ({
  authClient: {
    requestCode: jest.fn(async () => ({ testMode: false })),
    verify: jest.fn(async () => ({
      ok: true,
      session: { accessToken: 'a', user: { email: 'x' } },
    })),
  },
}));

const mockScreen = ((
  globalThis as { __estadosScreen?: { os: string; width: number } }
).__estadosScreen ??= { os: 'web', width: 1440 });
jest.mock('react-native/Libraries/Utilities/Platform', () => ({
  __esModule: true,
  default: {
    get OS() {
      return (
        (globalThis as unknown as { __estadosScreen?: { os: string } }).__estadosScreen?.os ?? 'web'
      );
    },
    select: (spec: Record<string, unknown>) =>
      spec[
        (globalThis as unknown as { __estadosScreen?: { os: string } }).__estadosScreen?.os ?? 'web'
      ] ?? spec.default,
  },
}));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({
    width:
      (globalThis as unknown as { __estadosScreen?: { width: number } }).__estadosScreen?.width ??
      1440,
    height: 900,
    scale: 1,
    fontScale: 1,
  }),
}));

afterEach(() => {
  mockScreen.os = 'web';
  mockScreen.width = 1440;
  clearSessionExpired();
  jest.clearAllMocks();
});

interface Options {
  coachMode?: boolean;
  status?: 'sinSeñal' | 'todoSubido';
  client?: ReturnType<typeof fakeClient>;
  engine?: typeof idleSyncEngine;
  probe?: boolean;
  page?: ReactNode;
}

function Probe() {
  const { client } = useCoach();
  void client.listInvites();
  return null;
}

async function renderPanel(o: Options = {}) {
  pathname.current = '/alumnos';
  const repos = createInMemoryRepositories({ seed: false });
  await repos.settings.update({ coachMode: o.coachMode ?? true });
  // The engine itself reports the account and the signal (no web preview: its logout would be faked).
  const base = o.engine ?? idleSyncEngine;
  const snapshot = { ...base.getSnapshot(), hasAccount: true, status: o.status ?? 'todoSubido' };
  const engine = { ...base, getSnapshot: () => snapshot };
  const client =
    o.client ??
    fakeClient({
      getProfile: jest.fn(async () => ok({ displayName: 'Juan Pérez' })),
    });
  await render(
    <DataProvider repositories={repos}>
      <SyncProvider engine={engine} preview={null}>
        <CoachProvider engine={engine} client={client} cache={createCoachCache()}>
          <WebShell>
            {o.page ?? <Text>contenido</Text>}
            {o.probe ? <Probe /> : null}
          </WebShell>
        </CoachProvider>
      </SyncProvider>
    </DataProvider>,
  );
  return repos;
}

describe('OfflineBanner', () => {
  it('says there is no connection and offers to retry', async () => {
    const syncNow = jest.fn(async () => undefined);
    await renderPanel({ status: 'sinSeñal', engine: { ...idleSyncEngine, syncNow } });
    expect(await screen.findByText('Sin conexión.')).toBeTruthy();
    expect(
      screen.getByText(/Para asignar, comentar o guardar cambios hace falta internet/),
    ).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Reintentar'));
    expect(syncNow).toHaveBeenCalled();
    expect(screen.getByText('contenido')).toBeTruthy();
  });

  it('is not there with a connection', async () => {
    await renderPanel({ status: 'todoSubido' });
    expect(await screen.findByText('PROFES')).toBeTruthy();
    expect(screen.queryByText('Sin conexión.')).toBeNull();
  });
});

describe('SessionExpired', () => {
  it('shows the window over the page when the session is refused for good', async () => {
    await renderPanel({
      client: fakeClient({ listInvites: jest.fn(() => fail('unauthorized')) }),
      probe: true,
    });
    expect(await screen.findByText('Tu sesión venció')).toBeTruthy();
    expect(screen.getByText(/Lo que estabas armando quedó guardado/)).toBeTruthy();
    // The page underneath is still mounted: nothing the coach had is lost.
    expect(screen.getByText('contenido', { includeHiddenElements: true })).toBeTruthy();
  });

  it('does not show it when another refresh still works', async () => {
    const engine = { ...idleSyncEngine, getAccessToken: jest.fn(async () => 'token') };
    await renderPanel({
      engine,
      client: fakeClient({ listInvites: jest.fn(() => fail('unauthorized')) }),
      probe: true,
    });
    await waitFor(() => expect(engine.getAccessToken).toHaveBeenCalled());
    expect(screen.queryByText('Tu sesión venció')).toBeNull();
  });

  it('sends a code and logs in again with this tab device', async () => {
    const { authClient } = jest.requireMock('../lib/account/authClient') as {
      authClient: { requestCode: jest.Mock; verify: jest.Mock };
    };
    const login = jest.fn(async () => undefined);
    await renderPanel({
      engine: { ...idleSyncEngine, login },
      client: fakeClient({ listInvites: jest.fn(() => fail('unauthorized')) }),
      probe: true,
    });
    await screen.findByText('Tu sesión venció');
    await fireEvent.changeText(screen.getByLabelText('Email'), 'lucia@mail.com');
    await fireEvent.press(screen.getByLabelText('Mandar código'));
    await waitFor(() => expect(authClient.requestCode).toHaveBeenCalled());
    await fireEvent.changeText(await screen.findByLabelText('Código de 6 números'), '482913');
    await waitFor(() => expect(login).toHaveBeenCalled());
    expect(authClient.verify).toHaveBeenCalledWith('lucia@mail.com', '482913', 'tab-1');
    await waitFor(() => expect(screen.queryByText('Tu sesión venció')).toBeNull());
    expect(screen.getByText('contenido')).toBeTruthy();
  });

  it('guardUnauthorized reports only «unauthorized» and returns the result untouched', async () => {
    const seen = jest.fn();
    const client = guardUnauthorized(
      fakeClient({
        listInvites: jest.fn(() => fail('unauthorized')),
        listLinks: jest.fn(() => fail('offline')),
      }),
      seen,
    );
    expect(await client.listLinks()).toEqual({ ok: false, reason: 'offline' });
    await act(async () => undefined);
    expect(seen).not.toHaveBeenCalled();
    expect(await client.listInvites()).toEqual({ ok: false, reason: 'unauthorized' });
    await act(async () => undefined);
    expect(seen).toHaveBeenCalledTimes(1);
  });
});

describe('Writes without a connection', () => {
  it('the comment composer keeps the draft, disables send and says why', async () => {
    const onSend = jest.fn(async () => null);
    await renderPanel({ status: 'sinSeñal', page: <ProfileComposer onSend={onSend} /> });
    await fireEvent.changeText(screen.getByTestId('comment-field'), 'Buen entreno');
    expect(screen.getByTestId('comment-field').props.value).toBe('Buen entreno');
    await fireEvent.press(screen.getByLabelText('Enviar comentario'));
    expect(onSend).not.toHaveBeenCalled();
    expect(
      screen.getAllByText(/Sin conexión: para guardar hace falta internet/).length,
    ).toBeGreaterThan(0);
  });

  it('the invite dialog cannot generate a code', async () => {
    await renderPanel({ status: 'sinSeñal', page: <InviteDialog onClose={() => undefined} /> });
    expect(screen.getByLabelText('Generar código').props.accessibilityState.disabled).toBe(true);
  });
});

describe('Empty states', () => {
  it('the ficha of a student without workouts asks to assign a program', async () => {
    const onAssign = jest.fn();
    await render(<NoWorkoutsEmpty firstName="Ana" onAssign={onAssign} />);
    expect(screen.getByText('Todavía no entrenó')).toBeTruthy();
    expect(screen.getByText(/Cuando Ana haga su primer entreno/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Asignarle un programa'));
    expect(onAssign).toHaveBeenCalled();
  });

  it('the panel list without students says so and offers to invite', async () => {
    await renderPanel({ page: <AlumnosScreen /> });
    expect(await screen.findByText('Todavía no tenés alumnos')).toBeTruthy();
    expect(screen.getByLabelText('Invitar alumno')).toBeTruthy();
    expect(screen.getByLabelText('Armar un programa')).toBeTruthy();
  });
});

describe('Student on the panel (W-1a)', () => {
  it('shows «Tu Kalk está en el teléfono» with the QR instead of the panel', async () => {
    await renderPanel({
      coachMode: false,
      client: fakeClient({
        getProfile: jest.fn(async () => ok({ displayName: 'Juan Pérez' })),
        listLinks: jest.fn(async () =>
          ok({
            asCoach: [],
            asStudent: [
              {
                id: 'l1',
                status: 'active' as const,
                createdAt: '2026-01-01T00:00:00.000Z',
                consentAt: '2026-01-01T00:00:00.000Z',
                other: { userId: 'c1', displayName: 'Lucía Fernández', email: 'l@x.com' },
              },
            ],
          }),
        ),
      }),
    });
    expect(await screen.findByText(/Hola, Juan\./)).toBeTruthy();
    expect(screen.getByText(/Tu Kalk está en el teléfono/)).toBeTruthy();
    expect(await screen.findByText(/comentarios de Lucía/)).toBeTruthy();
    expect(screen.getByLabelText('Código QR para abrir o bajar Kalk')).toBeTruthy();
    expect(screen.queryByText('PROFES')).toBeNull();
  });

  it('«Soy profe» turns the coach side on and the panel shows up', async () => {
    const repos = await renderPanel({ coachMode: false });
    await fireEvent.press(await screen.findByLabelText('Soy profe: quiero invitar alumnos'));
    expect(await screen.findByText('PROFES')).toBeTruthy();
    expect((await repos.settings.get()).coachMode).toBe(true);
  });

  it('«Salir» logs out', async () => {
    const logout = jest.fn(async (_options?: { force?: boolean }) => ({
      loggedOut: true,
      pending: 0,
    }));
    await renderPanel({ coachMode: false, engine: { ...idleSyncEngine, logout } });
    await fireEvent.press(await screen.findByLabelText('Salir'));
    expect(logout).toHaveBeenCalledWith({ force: true });
  });

  it('the QR encodes the configured site URL', async () => {
    await render(<QrCode value={SITE_URL} size={96} label="qr" />);
    const drawn = JSON.stringify(screen.toJSON());
    expect(drawn).toContain(qrPath(encode(SITE_URL, { border: 0, ecc: 'M' }).data));
    expect(qrPath(encode('a', { border: 0 }).data)).not.toBe(
      qrPath(encode('b', { border: 0 }).data),
    );
  });

  it('native never mounts any of the panel states', async () => {
    mockScreen.os = 'ios';
    mockScreen.width = 393;
    await render(
      <SyncProvider engine={idleSyncEngine} preview={{ hasAccount: true, status: 'sinSeñal' }}>
        <PanelGate panel={<WebShell>{null}</WebShell>} phone={<Text>teléfono</Text>} />
      </SyncProvider>,
    );
    expect(screen.getByText('teléfono')).toBeTruthy();
    expect(screen.queryByText('Sin conexión.')).toBeNull();
    expect(screen.queryByText('Tu sesión venció')).toBeNull();
    expect(screen.queryByText(/Tu Kalk está en el teléfono/)).toBeNull();
  });
});

describe('Sidebar without a name', () => {
  it('falls back to the email initial, then to «Profe»', () => {
    expect(avatarInitials('Lucía Fernández', 'x@y.com')).toBe('LF');
    expect(avatarInitials('', 'lucia@y.com')).toBe('L');
    expect(avatarInitials('', '')).toBe('P');
    expect(displayLabel('', 'lucia@y.com')).toBe('lucia@y.com');
    expect(displayLabel('', '')).toBe('Profe');
  });
});
