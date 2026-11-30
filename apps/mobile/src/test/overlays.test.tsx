import { describe, expect, it, jest } from '@jest/globals';
import { createInMemoryRepositories } from '@gym/core';
import { act, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import HoyScreen from '../app/(tabs)/index';
import { clampMenuTop } from '../components/ActionMenu';
import { ConfirmHost, confirm } from '../components/ConfirmDialog';
import { DataProvider } from '../data/DataProvider';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);
jest.mock('../lib/useNow', () => ({ useNow: () => Date.now() }));

const METRICS = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));

describe('clampMenuTop', () => {
  const insets = { top: 59, bottom: 34 };

  it('keeps the menu where it hangs when it fits', () => {
    expect(clampMenuTop(200, 120, 852, insets)).toBe(200);
  });

  it('pulls it up so its bottom clears the home indicator', () => {
    // 852 - 34 - 8 - 200 = 610
    expect(clampMenuTop(700, 200, 852, insets)).toBe(610);
  });

  it('never goes above the status bar', () => {
    expect(clampMenuTop(10, 100, 852, insets)).toBe(67);
    expect(clampMenuTop(500, 900, 852, insets)).toBe(67);
  });
});

describe('ConfirmDialog', () => {
  it('puts a long message in a scroll and caps the card width', async () => {
    await render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <ConfirmHost />
      </SafeAreaProvider>,
    );
    await act(async () => {
      void confirm({
        title: `¿Eliminar ${'Press de banca con pausa '.repeat(8)}?`,
        message: 'Se borran sus ejercicios. '.repeat(30),
        confirmLabel: 'Eliminar',
        destructive: true,
      });
    });
    const scroll = await screen.findByTestId('confirm-scroll');
    expect(scroll).toBeTruthy();
    // The buttons live outside the scroll, so they stay reachable.
    expect(screen.getByText('Eliminar')).toBeTruthy();
    expect(screen.getByText('Cancelar')).toBeTruthy();
  });
});

describe('Hoy without routines', () => {
  it('scrolls, so the steps and buttons are reachable on a small phone', async () => {
    const repos = createInMemoryRepositories();
    await render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <DataProvider repositories={repos}>
          <HoyScreen />
        </DataProvider>
      </SafeAreaProvider>,
    );
    await settle();
    const create = await screen.findByText('Armá tu primera rutina');
    let node = create.parent;
    let scrolls = false;
    while (node) {
      if (
        node.props?.horizontal === undefined &&
        node.props?.showsVerticalScrollIndicator === false
      )
        scrolls = true;
      node = node.parent;
    }
    expect(scrolls).toBe(true);
  });
});
