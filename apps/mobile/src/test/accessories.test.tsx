import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { createInMemoryRepositories, type Repositories } from '@gym/core';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import PerfilScreen from '../app/(tabs)/perfil';
import CreateAccessorySheet from '../app/accesorio/nuevo';
import NewExerciseScreen from '../app/ejercicio/nuevo';
import { DataProvider } from '../data/DataProvider';

import { router, routeParams } from './routerMock';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);

const METRICS = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};

/** Lets pending repository writes settle. */
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));

async function renderWith(repos: Repositories, node: React.ReactElement) {
  await render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <DataProvider repositories={repos}>{node}</DataProvider>
    </SafeAreaProvider>,
  );
  await settle();
}

describe('Accessories in Perfil (design/AC1)', () => {
  beforeEach(() => {
    routeParams.current = {};
    jest.clearAllMocks();
  });

  it('with the switch off the picker is hidden; on, it lists the catalog', async () => {
    const repos = createInMemoryRepositories();
    await renderWith(repos, <PerfilScreen />);
    const toggle = await screen.findByLabelText('Accesorios por serie');
    expect(screen.queryByTestId('accessory-picker')).toBeNull();
    expect(screen.queryByText('Straps')).toBeNull();

    await fireEvent.press(toggle);
    await settle();
    expect((await repos.settings.get()).accessoriesEnabled).toBe(true);
    expect(await screen.findByTestId('accessory-picker')).toBeTruthy();
    expect(screen.getByText('Straps')).toBeTruthy();
    expect(screen.getAllByText('Tracciones')).toHaveLength(2); // Straps and Magnesio
    expect(screen.getByText('Sentadilla y peso muerto')).toBeTruthy();
    expect(screen.getByText('0 elegidos')).toBeTruthy();
  });

  it('ticking an accessory persists it and updates the counter', async () => {
    const repos = createInMemoryRepositories();
    await repos.settings.update({ accessoriesEnabled: true });
    await renderWith(repos, <PerfilScreen />);
    await fireEvent.press(await screen.findByLabelText('Cinturón'));
    await settle();
    expect(screen.getByText('1 elegido')).toBeTruthy();
    const belt = (await repos.accessories.list()).find((a) => a.name === 'Cinturón');
    expect(belt?.isVisible).toBe(true);
  });

  it('the create sheet rejects a repeated name without case and creates a new one ticked', async () => {
    const repos = createInMemoryRepositories();
    await renderWith(repos, <CreateAccessorySheet />);
    const input = screen.getByLabelText('Nombre del accesorio');
    await fireEvent.changeText(input, 'straps');
    await fireEvent.press(screen.getByText('Crear'));
    await settle();
    expect(screen.getByText('Ya tenés un accesorio con ese nombre.')).toBeTruthy();
    expect((await repos.accessories.list()).filter((a) => /straps/i.test(a.name))).toHaveLength(1);
    expect(router.back).not.toHaveBeenCalled();

    await fireEvent.changeText(input, 'Banda elástica');
    expect(screen.queryByText('Ya tenés un accesorio con ese nombre.')).toBeNull();
    await fireEvent.press(screen.getByText('Crear'));
    await settle();
    const created = (await repos.accessories.list()).find((a) => a.name === 'Banda elástica');
    expect(created?.isVisible).toBe(true);
    expect(created?.isCustom).toBe(true);
    expect(router.back).toHaveBeenCalled();
  });
});

describe('Movement of a custom exercise (S9 §4)', () => {
  beforeEach(() => {
    routeParams.current = {};
    jest.clearAllMocks();
  });

  it('defaults to "Aislado" and saves the picked movement', async () => {
    const repos = createInMemoryRepositories();
    await renderWith(repos, <NewExerciseScreen />);
    await fireEvent.changeText(screen.getByLabelText('Nombre del ejercicio'), 'Remo raro');
    await fireEvent.press(screen.getByText('Espalda'));
    await fireEvent.press(screen.getByLabelText('Más detalles'));
    expect(screen.getByRole('button', { name: 'Aislado', selected: true })).toBeTruthy();
    await fireEvent.press(screen.getByText('Tracción'));
    await fireEvent.press(screen.getByText('Guardar ejercicio'));
    await settle();
    const saved = (await repos.exercises.list()).find((e) => e.name === 'Remo raro');
    expect(saved?.isCustom).toBe(true);
    expect(saved?.movementPattern).toBe('pull');
  });

  it('a custom exercise created without picking is "isolation"', async () => {
    const repos = createInMemoryRepositories();
    await renderWith(repos, <NewExerciseScreen />);
    await fireEvent.changeText(screen.getByLabelText('Nombre del ejercicio'), 'Otro');
    await fireEvent.press(screen.getByText('Espalda'));
    await fireEvent.press(screen.getByText('Guardar ejercicio'));
    await settle();
    const saved = (await repos.exercises.list()).find((e) => e.name === 'Otro');
    expect(saved?.movementPattern).toBe('isolation');
  });
});
