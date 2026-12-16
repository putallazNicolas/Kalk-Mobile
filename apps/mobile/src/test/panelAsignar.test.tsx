import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { createCoachCache, createInMemoryRepositories, type CoachStudent } from '@gym/core';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import AlumnosScreen from '../app/(tabs)/alumnos';
import { AssignDialog } from '../components/panel/AssignDialog';
import { DataProvider } from '../data/DataProvider';
import { CoachProvider } from '../lib/coach/CoachProvider';
import { idleSyncEngine, SyncProvider } from '../lib/sync/SyncProvider';

import { makeRoutine } from './assignHarness';
import { fakeClient, ok, student } from './coachHarness';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);
jest.mock('../lib/useNow', () => ({ useNow: () => Date.now() }));

const mockScreen = ((
  globalThis as { __asignarScreen?: { os: string; width: number } }
).__asignarScreen ??= { os: 'web', width: 1440 });
jest.mock('react-native/Libraries/Utilities/Platform', () => ({
  __esModule: true,
  default: {
    get OS() {
      return (
        (globalThis as unknown as { __asignarScreen?: { os: string } }).__asignarScreen?.os ?? 'web'
      );
    },
    select: (spec: Record<string, unknown>) =>
      spec[
        (globalThis as unknown as { __asignarScreen?: { os: string } }).__asignarScreen?.os ?? 'web'
      ] ?? spec.default,
  },
}));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({
    width:
      (globalThis as unknown as { __asignarScreen?: { width: number } }).__asignarScreen?.width ??
      1440,
    height: 900,
    scale: 1,
    fontScale: 1,
  }),
}));

afterEach(() => {
  mockScreen.os = 'web';
  mockScreen.width = 1440;
  jest.clearAllMocks();
});

const people = (n: number): CoachStudent[] =>
  Array.from({ length: n }, (_, i) => student(`u${i + 1}`, `Alumno ${i + 1}`));

interface Options {
  students?: CoachStudent[];
  routineName?: string;
  withRoutineId?: boolean;
  offline?: boolean;
  assignResult?: unknown;
}

async function renderDialog(o: Options = {}) {
  const repos = createInMemoryRepositories();
  const routineId = await makeRoutine(repos, o.routineName ?? 'Fuerza 4 días', 1);
  const assign = jest.fn(async () => ok({ assignments: [] }));
  const client = fakeClient({
    students: jest.fn(async () => ok({ students: o.students ?? people(3) })),
    assign: o.assignResult ?? assign,
  });
  const base = idleSyncEngine;
  const snapshot = {
    ...base.getSnapshot(),
    hasAccount: true,
    status: o.offline ? ('sinSeñal' as const) : ('todoSubido' as const),
  };
  const engine = { ...base, getSnapshot: () => snapshot };
  const onClose = jest.fn();
  await render(
    <DataProvider repositories={repos}>
      <SyncProvider engine={engine} preview={null}>
        <CoachProvider engine={engine} client={client} cache={createCoachCache()}>
          <AssignDialog
            routineId={o.withRoutineId === false ? undefined : routineId}
            onClose={onClose}
          />
        </CoachProvider>
      </SyncProvider>
    </DataProvider>,
  );
  return { client, assign, onClose, routineId };
}

const pick = async (name: string) => fireEvent.press(await screen.findByLabelText(name));

describe('AssignDialog', () => {
  it('the Space bar toggles a student (a browser only presses a checkbox with Enter)', async () => {
    await renderDialog();
    const row = await screen.findByLabelText('Alumno 1');
    await fireEvent(row, 'keyDown', { nativeEvent: { key: ' ' }, preventDefault: jest.fn() });
    expect(screen.getByText('ALUMNOS · 1 ELEGIDO')).toBeTruthy();
    await fireEvent(row, 'keyDown', { nativeEvent: { key: ' ' }, preventDefault: jest.fn() });
    expect(screen.getByText('ALUMNOS · 0 ELEGIDOS')).toBeTruthy();
  });

  it('assigns one routine to 3 students with one adjustment', async () => {
    const { client, assign, routineId } = await renderDialog();
    await pick('Alumno 1');
    await pick('Alumno 2');
    await pick('Alumno 3');
    expect(screen.getByText('ALUMNOS · 3 ELEGIDOS')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Siguiente'));

    const kg = await screen.findAllByLabelText(/^Alumno 2, .*, Kg$/);
    await fireEvent(kg[0]!, 'focus');
    await fireEvent.changeText(kg[0]!, '80');
    await fireEvent(kg[0]!, 'blur');
    expect(await screen.findByText('1 cambio')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Asignar a 3 alumnos'));
    await waitFor(() => expect(screen.getByText('Asignado')).toBeTruthy());
    expect(client.assign).toHaveBeenCalledTimes(2);
    const calls = assign.mock.calls as unknown as [
      {
        studentIds: string[];
        sourceRoutineId: string;
        startWeek: number;
        program: { weeks: { days: { exercises: { plannedSets: { weightKg?: number }[] }[] }[] }[] };
      },
    ][];
    const [same, adjusted] = calls.map((c) => c[0]);
    expect(same?.studentIds).toEqual(['u1', 'u3']);
    expect(adjusted?.studentIds).toEqual(['u2']);
    expect(same?.sourceRoutineId).toBe(routineId);
    expect(same?.startWeek).toBe(0);
    expect(same?.program.weeks[0]?.days[0]?.exercises[0]?.plannedSets[0]?.weightKg).toBe(100);
    expect(adjusted?.program.weeks[0]?.days[0]?.exercises[0]?.plannedSets[0]?.weightKg).toBe(80);
  });

  it('Tab keeps what was typed and an invalid value says why', async () => {
    await renderDialog({ students: people(2) });
    await pick('Alumno 1');
    await fireEvent.press(screen.getByLabelText('Siguiente'));
    const [sets] = await screen.findAllByLabelText(/^Alumno 1, .*, Ser\.$/);
    await fireEvent(sets!, 'focus');
    await fireEvent.changeText(sets!, '4');
    await fireEvent(sets!, 'keyPress', { nativeEvent: { key: 'Tab' } });
    expect(await screen.findByText('1 cambio')).toBeTruthy();
    const [reps] = screen.getAllByLabelText(/^Alumno 1, .*, Reps$/);
    await fireEvent(reps!, 'focus');
    await fireEvent.changeText(reps!, '');
    await fireEvent(reps!, 'keyPress', { nativeEvent: { key: 'Enter' } });
    expect(await screen.findByText(/Escribí las reps/)).toBeTruthy();
  });

  it('the header takes «-10%» for a student', async () => {
    await renderDialog({ students: people(2) });
    await pick('Alumno 1');
    await fireEvent.press(screen.getByLabelText('Siguiente'));
    const box = await screen.findByLabelText('Porcentaje para Alumno 1');
    await fireEvent.changeText(box, '-10%');
    await fireEvent(box, 'submitEditing');
    expect(await screen.findByText('1 cambio')).toBeTruthy();
    const [kg] = screen.getAllByLabelText(/^Alumno 1, .*, Kg$/);
    expect(kg!.props.value).toBe('90');
  });

  it('lists 30 students, searches and keeps the picks while searching', async () => {
    await renderDialog({ students: people(30) });
    expect(await screen.findAllByRole('checkbox')).toHaveLength(30);
    await pick('Alumno 3');
    await fireEvent.changeText(screen.getByLabelText('Buscar alumno'), 'alumno 2');
    // 2, 20..29
    expect(screen.getAllByRole('checkbox')).toHaveLength(11);
    await pick('Alumno 25');
    expect(screen.getByText('ALUMNOS · 2 ELEGIDOS')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Buscar alumno'), 'zzz');
    expect(screen.getByText('Nadie se llama así entre tus alumnos.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Buscar alumno'), '');
    expect(screen.getByText('ALUMNOS · 2 ELEGIDOS')).toBeTruthy();
  });

  it('a long routine name stays on one line and is announced in full', async () => {
    const name = 'Fuerza e hipertrofia bloque de verano 24';
    await renderDialog({ withRoutineId: false, routineName: name });
    const row = await screen.findByLabelText(name);
    expect(row).toBeTruthy();
    expect(screen.getByText(name).props.numberOfLines).toBe(1);
    await fireEvent.press(row);
    await fireEvent.press(screen.getByLabelText('Siguiente'));
    expect(await screen.findByText(`Asignar «${name}»`)).toBeTruthy();
  });

  it('shows no week anywhere', async () => {
    await renderDialog({ students: people(2) });
    await pick('Alumno 1');
    expect(screen.queryByText(/semana|progresi/i)).toBeNull();
    await fireEvent.press(screen.getByLabelText('Siguiente'));
    await screen.findByText('Igual al programa');
    expect(screen.queryByText(/semana|progresi/i)).toBeNull();
  });

  it('offline turns confirm off, says why and assigns nothing', async () => {
    const { assign } = await renderDialog({ offline: true, students: people(2) });
    await pick('Alumno 1');
    await fireEvent.press(screen.getByLabelText('Siguiente'));
    await screen.findByText('Igual al programa');
    const confirm = screen.getByLabelText('Asignar a 1 alumno');
    expect(confirm.props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(confirm);
    expect(assign).not.toHaveBeenCalled();
    expect(
      screen.getAllByText(/Sin conexión: para guardar hace falta internet/).length,
    ).toBeGreaterThan(0);
  });

  it('keeps the rest and says who is missing when a call fails halfway', async () => {
    let n = 0;
    const assignResult = jest.fn(async () =>
      n++ === 0 ? ok({ assignments: [] }) : { ok: false as const, reason: 'offline' as const },
    );
    await renderDialog({ assignResult });
    await pick('Alumno 1');
    await pick('Alumno 2');
    await fireEvent.press(screen.getByLabelText('Siguiente'));
    const kg = await screen.findAllByLabelText(/^Alumno 2, .*, Kg$/);
    await fireEvent(kg[0]!, 'focus');
    await fireEvent.changeText(kg[0]!, '80');
    await fireEvent(kg[0]!, 'blur');
    await fireEvent.press(screen.getByLabelText('Asignar a 2 alumnos'));
    expect(await screen.findByText(/Se asignó a Alumno\. Falta Alumno:/)).toBeTruthy();
  });
});

describe('on the phone', () => {
  it('the student tab never mounts the assign dialog', async () => {
    mockScreen.os = 'ios';
    mockScreen.width = 393;
    const repos = createInMemoryRepositories();
    await render(
      <DataProvider repositories={repos}>
        <SyncProvider engine={idleSyncEngine} preview={null}>
          <CoachProvider
            engine={idleSyncEngine}
            client={fakeClient({ students: jest.fn(async () => ok({ students: people(2) })) })}
            cache={createCoachCache()}
          >
            <AlumnosScreen />
          </CoachProvider>
        </SyncProvider>
      </DataProvider>,
    );
    await screen.findByText('Alumno 1');
    expect(screen.queryByText('Asignar programa')).toBeNull();
    expect(screen.queryByText(/^Asignar «/)).toBeNull();
  });
});
