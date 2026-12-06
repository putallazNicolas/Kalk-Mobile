import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { createDomainServices, createInMemoryRepositories, type Repositories } from '@gym/core';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { PinnedNote, PINNED_NOTE_PLACEHOLDER } from '../components/PinnedNote';
import { ActiveWorkout } from '../components/workout/ActiveWorkout';
import { DataProvider } from '../data/DataProvider';
import { appendShortcut, cleanNote } from '../lib/note';

import { routeParams } from './routerMock';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);
jest.mock('../components/workout/RestTimerBar', () => {
  const { Text } = jest.requireActual('react-native') as typeof import('react-native');
  return { RestTimerBar: () => <Text>REST BAR</Text> };
});
jest.mock('../lib/useNow', () => ({ useNow: () => Date.now() }));

const METRICS = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};
const wait = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

beforeEach(() => {
  routeParams.current = {};
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('note helpers', () => {
  it('shortcuts add " · " after text, and nothing after a separator or an empty draft', () => {
    expect(appendShortcut('', 'Asiento: ')).toBe('Asiento: ');
    expect(appendShortcut('Asiento: 4', 'Agarre: ')).toBe('Asiento: 4 · Agarre: ');
    expect(appendShortcut('Asiento: 4 · ', 'Polea: ')).toBe('Asiento: 4 · Polea: ');
  });

  it('cleaning drops trailing spaces and separators; nothing left is null', () => {
    expect(cleanNote('Asiento: 4 · Agarre: ')).toBe('Asiento: 4 · Agarre:');
    expect(cleanNote('  hola · ')).toBe('hola');
    expect(cleanNote(' · ')).toBeNull();
    expect(cleanNote('')).toBeNull();
  });
});

describe('PinnedNote', () => {
  function show(note: string | undefined) {
    return render(<PinnedNote note={note} name="Mariposa" onPress={jest.fn()} />);
  }

  it('empty: the dashed placeholder', async () => {
    await show(undefined);
    expect(screen.getByText(PINNED_NOTE_PLACEHOLDER)).toBeTruthy();
    expect(screen.getByLabelText('Agregar nota fija de Mariposa')).toBeTruthy();
  });

  it('long: one line with an ellipsis', async () => {
    const long = 'Asiento en 4 · Agarre cerrado · Codos pegados al cuerpo · '.repeat(4);
    await show(long);
    const text = screen.getByText(long.trim());
    expect(text.props.numberOfLines).toBe(1);
    expect(text.props.ellipsizeMode).toBe('tail');
  });

  it('emoji stays as written', async () => {
    await show('Asiento 4 💪🔥');
    expect(screen.getByText('Asiento 4 💪🔥')).toBeTruthy();
  });
});

async function open(initialNote?: string) {
  const repos: Repositories = createInMemoryRepositories();
  const services = createDomainServices(repos);
  const catalog = await repos.exercises.list();
  const target = catalog.find((e) => e.name === 'Press banca') ?? catalog[0]!;
  const free = await services.startFreeWorkout();
  const added = await services.addExercisesToWorkout(free.id, [target.id]);
  await repos.workouts.addSet(added.exercises[0]!.id);
  if (initialNote) await repos.exercises.setNotes(target.id, initialNote);
  const initial = (await repos.workouts.getById(free.id))!;
  await render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <DataProvider repositories={repos}>
          <ActiveWorkout
            initial={initial}
            names={Object.fromEntries(catalog.map((e) => [e.id, e.name]))}
            previous={{}}
            bests={{}}
            unit="kg"
            restTimerEnabled
            restNotifications="off"
            notes={initialNote ? { [target.id]: initialNote } : undefined}
          />
        </DataProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
  await wait(0);
  const stored = async () => (await repos.exercises.getById(target.id))!.notes;
  return { repos, target, stored };
}

const openComposer = (name: string) =>
  fireEvent.press(screen.getByLabelText(new RegExp(`nota fija de ${name}`, 'i')));

describe('NoteComposer on the fixed note', () => {
  it('shortcuts write "Asiento: " and chain with " · "; Listo saves on a catalog exercise', async () => {
    const { target, stored } = await open();
    await openComposer(target.name);
    const field = screen.getByLabelText('Nota fija');
    await fireEvent.press(screen.getByLabelText('Asiento'));
    expect(field.props.value).toBe('Asiento: ');
    await fireEvent.changeText(field, 'Asiento: 4');
    await fireEvent.press(screen.getByLabelText('Agarre'));
    expect(screen.getByLabelText('Nota fija').props.value).toBe('Asiento: 4 · Agarre: ');
    await fireEvent.changeText(screen.getByLabelText('Nota fija'), 'Asiento: 4 · Agarre: ancho');
    await fireEvent.press(screen.getByLabelText('Listo'));
    await wait(10);
    expect(await stored()).toBe('Asiento: 4 · Agarre: ancho');
    // Back in the card, the note is the PinnedNote line.
    expect(screen.getByText('Asiento: 4 · Agarre: ancho')).toBeTruthy();
  });

  it('Borrar empties the field and Listo stores nothing', async () => {
    const { target, stored } = await open('vieja');
    await openComposer(target.name);
    await fireEvent.press(screen.getByLabelText('Borrar'));
    expect(screen.getByLabelText('Nota fija').props.value).toBe('');
    await fireEvent.press(screen.getByLabelText('Listo'));
    await wait(10);
    expect(await stored()).toBeFalsy();
  });

  it('tapping outside saves', async () => {
    const { target, stored } = await open();
    await openComposer(target.name);
    await fireEvent.changeText(screen.getByLabelText('Nota fija'), 'Respaldo: 3');
    await fireEvent.press(screen.getByLabelText('Guardar y cerrar'));
    await wait(10);
    expect(await stored()).toBe('Respaldo: 3');
    expect(screen.queryByLabelText('Nota fija')).toBeNull();
  });
});

describe('rest bar while writing', () => {
  it('hides while the sheet is open, the rest keeps running in the header, and comes back', async () => {
    const { target } = await open();
    await fireEvent.changeText(screen.getByLabelText('Kg, serie 1'), '60');
    await fireEvent.changeText(screen.getByLabelText('Repeticiones, serie 1'), '10');
    await fireEvent.press(screen.getByLabelText('Completar serie 1'));
    await wait(30);
    expect(screen.getByText('REST BAR')).toBeTruthy();

    await openComposer(target.name);
    expect(screen.queryByText('REST BAR')).toBeNull();
    expect(screen.getByTestId('note-rest-chip')).toBeTruthy();
    expect(screen.getByText(/^DESCANSO \d+:\d\d$/)).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Listo'));
    await wait(10);
    expect(screen.getByText('REST BAR')).toBeTruthy();
  });
});
