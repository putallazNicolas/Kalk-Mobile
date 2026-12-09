import { describe, expect, it, jest } from '@jest/globals';
import type { SyncSnapshot } from '@gym/core';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SyncIndicator } from '../components/sync/SyncIndicator';
import { idleSyncEngine, SyncProvider } from '../lib/sync/SyncProvider';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);

const withAccount: Partial<SyncSnapshot> = { hasAccount: true, pending: 0 };

async function show(preview: Partial<SyncSnapshot>, duringWorkout = false) {
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 393, height: 852 },
        insets: { top: 59, left: 0, right: 0, bottom: 34 },
      }}
    >
      <SyncProvider engine={idleSyncEngine} preview={preview}>
        <SyncIndicator duringWorkout={duringWorkout} />
      </SyncProvider>
    </SafeAreaProvider>,
  );
}

describe('SyncIndicator (A5)', () => {
  it('shows nothing when everything is uploaded', async () => {
    await show({ ...withAccount, status: 'todoSubido' });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the count with changes pending', async () => {
    await show({ ...withAccount, status: 'pendiente', pending: 3 });
    expect(screen.getByRole('button', { name: '3 cambios sin subir. Ver detalle' })).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
  });

  it('shows the count without signal', async () => {
    await show({ ...withAccount, status: 'sinSeñal', pending: 999 });
    expect(screen.getByRole('button', { name: '999 cambios sin subir. Ver detalle' })).toBeTruthy();
  });

  it('shows the error without a count', async () => {
    await show({ ...withAccount, status: 'error', pending: 3 });
    expect(
      screen.getByRole('button', { name: 'No pudimos subir tus cambios. Ver detalle' }),
    ).toBeTruthy();
    expect(screen.queryByText('3')).toBeNull();
  });

  it('is hidden during a workout, whatever the status', async () => {
    await show({ ...withAccount, status: 'error', pending: 3 }, true);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('is hidden without an account', async () => {
    await show({ hasAccount: false, status: 'pendiente', pending: 3 });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('opens the sheet on tap', async () => {
    await show({ ...withAccount, status: 'sinSeñal', pending: 3 });
    await fireEvent.press(screen.getByRole('button', { name: '3 cambios sin subir. Ver detalle' }));
    expect(await screen.findByText('Ver detalle en Cuenta')).toBeTruthy();
  });
});
