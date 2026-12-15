import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { createCoachCache, createInMemoryRepositories } from '@gym/core';
import { render, screen } from '@testing-library/react-native';
import { Text, View } from 'react-native';

import { PanelGate } from '../components/panel/PanelGate';
import { WebShell, sectionOf } from '../components/panel/WebShell';
import { DataProvider } from '../data/DataProvider';
import { CoachProvider } from '../lib/coach/CoachProvider';
import { idleSyncEngine, SyncProvider } from '../lib/sync/SyncProvider';

import { fakeClient } from './coachHarness';
import { pathname, router } from './routerMock';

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

const Phone = () => <Text>teléfono</Text>;
const gate = (panel = <Text>panel</Text>) => render(<PanelGate panel={panel} phone={<Phone />} />);

describe('PanelGate', () => {
  it('web at 1440 mounts the panel and not the phone app', async () => {
    setScreen('web', 1440);
    await gate();
    expect(screen.getByText('panel')).toBeTruthy();
    expect(screen.queryByText('teléfono')).toBeNull();
  });

  it('web at 1024 is still the panel', async () => {
    setScreen('web', 1024);
    await gate();
    expect(screen.getByText('panel')).toBeTruthy();
  });

  it('the plain web preview at phone width keeps the phone app', async () => {
    setScreen('web', 393);
    await gate();
    expect(screen.getByText('teléfono')).toBeTruthy();
    expect(screen.queryByText('panel')).toBeNull();
  });

  it('native never mounts the shell, even at a tablet or desktop width', async () => {
    const Shell = jest.fn(() => <View />);
    for (const os of ['ios', 'android'] as const) {
      setScreen(os, 1440);
      const view = await render(
        <PanelGate
          panel={
            <>
              <Shell />
              <Text>panel</Text>
            </>
          }
          phone={<Phone />}
        />,
      );
      expect(screen.getByText('teléfono')).toBeTruthy();
      expect(screen.queryByText('panel')).toBeNull();
      await view.unmount();
    }
    expect(Shell).not.toHaveBeenCalled();
  });
});

async function renderShell(account: boolean, width: number, path = '/alumnos', coachMode = true) {
  pathname.current = path;
  setScreen('web', width);
  const repos = createInMemoryRepositories({ seed: false });
  await repos.settings.update({ coachMode });
  const client = fakeClient({
    getProfile: jest.fn(async () => ({
      ok: true as const,
      value: { displayName: 'Lucía Fernández' },
    })),
  } as never);
  await render(
    <DataProvider repositories={repos}>
      <SyncProvider engine={idleSyncEngine} preview={{ hasAccount: account }}>
        <CoachProvider engine={idleSyncEngine} client={client} cache={createCoachCache()}>
          <WebShell>
            <Text>contenido</Text>
          </WebShell>
        </CoachProvider>
      </SyncProvider>
    </DataProvider>,
  );
}

describe('WebShell', () => {
  it('shows the login (W1) without a session', async () => {
    await renderShell(false, 1440);
    expect(await screen.findByText(/Tus alumnos,/)).toBeTruthy();
    expect(screen.getByText('Tu email')).toBeTruthy();
    expect(screen.getByLabelText('Mandar código')).toBeTruthy();
    expect(screen.queryByLabelText('Alumnos')).toBeNull();
  });

  it('draws the 248 sidebar with the three sections and the coach at 1440', async () => {
    await renderShell(true, 1440);
    for (const label of ['Alumnos', 'Programas', 'Invitaciones'])
      expect(screen.getByText(label)).toBeTruthy();
    expect(await screen.findByText('PROFES')).toBeTruthy();
    expect(await screen.findByText('Lucía Fernández')).toBeTruthy();
    expect(screen.getByText('Conectado')).toBeTruthy();
    expect(screen.getByText('contenido')).toBeTruthy();
  });

  it('is icons only (labels only for accessibility) between 1024 and 1279', async () => {
    await renderShell(true, 1100);
    expect(await screen.findByLabelText('Programas')).toBeTruthy();
    expect(screen.queryByText('PROFES')).toBeNull();
    expect(screen.queryByText('Programas')).toBeNull();
    expect(screen.getByLabelText('Programas')).toBeTruthy();
  });

  it('sends a path the panel does not have to the student list', async () => {
    await renderShell(true, 1440, '/perfil');
    expect(router.replace).toHaveBeenCalledWith('/alumnos');
  });

  it('knows which section a path belongs to', () => {
    expect(sectionOf('/alumnos')).toBe('alumnos');
    expect(sectionOf('/alumnos/abc')).toBe('alumnos');
    expect(sectionOf('/programas/x')).toBe('programas');
    expect(sectionOf('/invitaciones')).toBe('invitaciones');
    expect(sectionOf('/perfil')).toBeNull();
    expect(sectionOf('/alumnosx')).toBeNull();
  });
});
