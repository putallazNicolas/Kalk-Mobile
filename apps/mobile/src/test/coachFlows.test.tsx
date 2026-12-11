import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { createCoachCache } from '@gym/core';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Share } from 'react-native';

import AlumnosScreen from '../app/(tabs)/alumnos';
import AcceptInviteRoute from '../app/profe/aceptar';
import CodeEntryRoute from '../app/profe/codigo';
import ProfeIntroSheet from '../app/profe/intro';
import InviteRoute from '../app/profe/invitar';
import MyCoachesRoute from '../app/profe/mis-profes';
import { TabBar } from '../components/TabBar';
import { pendingInvite } from '../lib/coach/pendingInvite';
import { weekStartIso } from '../lib/coach/students';
import { fail, fakeClient, HOUR, invite, link, ok, renderCoach, student } from './coachHarness';
import { expoRouterMock, router, routeParams } from './routerMock';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));

const clipboard = jest.requireMock<{ setStringAsync: jest.Mock<(s: string) => Promise<boolean>> }>(
  'expo-clipboard',
);

beforeEach(() => {
  jest.clearAllMocks();
  routeParams.current = {};
  pendingInvite.clear();
  router.canGoBack.mockReturnValue(true);
});

describe('Perfil → «Soy profe» → ProfeIntroSheet', () => {
  it('explains the three steps and turns coach mode on, then goes to InviteScreen', async () => {
    const { repos } = await renderCoach(<ProfeIntroSheet />);
    expect(screen.getByText('Entrenar a otros')).toBeTruthy();
    expect(screen.getByText('Invitás')).toBeTruthy();
    expect(screen.getByText('Armás y asignás')).toBeTruthy();
    expect(screen.getByText('Seguís')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Invitar a mi primer alumno' }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/profe/invitar'));
    expect((await repos.settings.get()).coachMode).toBe(true);
  });

  it('«Ahora no» also turns it on and lands on the empty Alumnos tab', async () => {
    const { repos } = await renderCoach(<ProfeIntroSheet />);
    await fireEvent.press(screen.getByRole('button', { name: 'Ahora no' }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/alumnos'));
    expect((await repos.settings.get()).coachMode).toBe(true);
  });
});

describe('TabBar', () => {
  const route = (name: string) => ({ key: name, name });
  function bar(hidden: string[]) {
    const names = ['index', 'rutinas', 'progreso', 'alumnos', 'perfil'];
    const props = {
      state: { index: 0, routes: names.map(route) },
      descriptors: Object.fromEntries(
        names.map((n) => [
          n,
          {
            options: {
              title: n === 'index' ? 'Hoy' : n[0]?.toUpperCase() + n.slice(1),
              ...(hidden.includes(n) ? { href: null } : {}),
            },
          },
        ]),
      ),
      emitter: { emit: () => ({ defaultPrevented: false }) },
      navigateToTab: () => undefined,
    };
    return props as unknown as Parameters<typeof TabBar>[0];
  }

  it('draws five tabs with Alumnos in coach mode', async () => {
    await renderCoach(<TabBar {...bar([])} />);
    expect(screen.getAllByRole('tab')).toHaveLength(5);
    expect(screen.getByRole('tab', { name: 'Alumnos' })).toBeTruthy();
  });

  it('draws only four without it', async () => {
    await renderCoach(<TabBar {...bar(['alumnos'])} />);
    expect(screen.getAllByRole('tab')).toHaveLength(4);
    expect(screen.queryByRole('tab', { name: 'Alumnos' })).toBeNull();
  });
});

describe('Alumnos tab', () => {
  it('empty state invites the first student', async () => {
    await renderCoach(<AlumnosScreen />);
    expect(await screen.findByText('Todavía no tenés alumnos')).toBeTruthy();
    expect(
      screen.getByText('Invitá al primero con un código o un link. Cuando acepte, aparece acá.'),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: '+ Invitar alumno' }));
    expect(router.push).toHaveBeenCalledWith('/profe/invitar');
  });

  it('lists linked students and invites with their states', async () => {
    const client = fakeClient({
      students: jest.fn(async () => ok({ students: [student('s1', 'Camila Rojas')] })),
      listInvites: jest.fn(async () =>
        ok({
          invites: [
            invite(),
            invite({ id: 'i2', label: 'Camila Rojas', status: 'accepted', code: 'KLK-7HPX' }),
            invite({
              id: 'i3',
              label: undefined,
              code: 'KLK-2KQM',
              expiresAt: new Date(Date.now() - HOUR).toISOString(),
            }),
          ],
        }),
      ),
    });
    await renderCoach(<AlumnosScreen />, { client });
    expect(await screen.findAllByText('Camila Rojas')).toHaveLength(2);
    expect(screen.getByText('Pendiente · vence en 18 h')).toBeTruthy();
    expect(screen.getByText('Aceptada')).toBeTruthy();
    expect(screen.getByText('Vencida')).toBeTruthy();
    expect(screen.getByText('Sin nombre')).toBeTruthy();
  });

  it('«Renovar» renews the expired invite and reloads', async () => {
    const client = fakeClient({
      listInvites: jest.fn(async () =>
        ok({
          invites: [invite({ id: 'x', expiresAt: new Date(Date.now() - HOUR).toISOString() })],
        }),
      ),
    });
    await renderCoach(<AlumnosScreen />, { client });
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Renovar la invitación de Juan Pérez' }),
    );
    await waitFor(() => expect(client.renewInvite).toHaveBeenCalledWith('x'));
    await waitFor(() => expect(client.listInvites).toHaveBeenCalledTimes(2));
  });

  it('a pending invite is cancelled (accessibility action of the swipe)', async () => {
    const client = fakeClient({
      listInvites: jest.fn(async () => ok({ invites: [invite({ id: 'p1' })] })),
    });
    await renderCoach(<AlumnosScreen />, { client });
    const row = await screen.findByLabelText('Juan Pérez, KLK-4829, pendiente');
    await fireEvent(row, 'accessibilityAction', { nativeEvent: { actionName: 'cancel' } });
    await waitFor(() => expect(client.cancelInvite).toHaveBeenCalledWith('p1'));
  });

  it('shows 30 invites with long names without crashing', async () => {
    const many = Array.from({ length: 30 }, (_, i) =>
      invite({
        id: `m${i}`,
        label: `Un alumno con un nombre larguísimo número ${i} que no entra en una línea`,
        code: `KLK-${i}ABC`.slice(0, 8),
      }),
    );
    const client = fakeClient({ listInvites: jest.fn(async () => ok({ invites: many })) });
    await renderCoach(<AlumnosScreen />, { client });
    expect(await screen.findAllByText(/Un alumno con un nombre larguísimo/)).toHaveLength(30);
  });

  it('without signal and with nothing downloaded before, says so and offers to retry', async () => {
    const client = fakeClient({
      students: jest.fn(() => fail('offline')),
      listInvites: jest.fn(() => fail('offline')),
    });
    await renderCoach(<AlumnosScreen />, { client });
    expect(await screen.findByText(/Sin señal\. Los alumnos se bajan de internet/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy();
  });

  it('without signal but with an earlier answer, marks it as the last one downloaded', async () => {
    const cache = createCoachCache();
    await cache.load('invites', () => ok({ invites: [invite()] }));
    await cache.load(`students:${weekStartIso(new Date())}`, () => ok({ students: [] }));
    const client = fakeClient({
      students: jest.fn(() => fail('offline')),
      listInvites: jest.fn(() => fail('offline')),
    });
    await renderCoach(<AlumnosScreen />, { client, cache });
    expect(await screen.findByText(/Sin señal\. Esto es lo último que bajamos/)).toBeTruthy();
    expect(screen.getByText('Juan Pérez')).toBeTruthy();
  });
});

describe('InviteScreen', () => {
  it('asks for the coach name once, creates the invite and shows code, link and expiry', async () => {
    const { client } = await renderCoach(<InviteRoute />);
    const name = await screen.findByLabelText('Tu nombre');
    expect(
      screen.getByRole('button', { name: 'Generar código' }).props.accessibilityState.disabled,
    ).toBe(true);
    await fireEvent.changeText(name, 'Lucía Fernández');
    await fireEvent.changeText(screen.getByLabelText('Nombre del alumno (opcional)'), 'Juan Pérez');
    await fireEvent.press(screen.getByRole('button', { name: 'Generar código' }));
    await waitFor(() => expect(client.setProfile).toHaveBeenCalledWith('Lucía Fernández'));
    expect(client.createInvite).toHaveBeenCalledWith('Juan Pérez');
    expect(await screen.findByText('KLK-4829')).toBeTruthy();
    expect(screen.getByText('kalk.test/i/KLK4829 · vence en 24 horas')).toBeTruthy();
    expect(screen.getByText('Código para Juan')).toBeTruthy();
  });

  it('does not ask for the name when the server already has one', async () => {
    const client = fakeClient({ getProfile: jest.fn(async () => ok({ displayName: 'Lucía' })) });
    await renderCoach(<InviteRoute />, { client });
    await screen.findByLabelText('Nombre del alumno (opcional)');
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Generar código' }).props.accessibilityState.disabled,
      ).toBe(false),
    );
    expect(screen.queryByLabelText('Tu nombre')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Generar código' }));
    await screen.findByText('KLK-4829');
    expect(client.setProfile).not.toHaveBeenCalled();
  });

  it('shares the message and copies link and code with a «Copiado» toast', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await renderCoach(<InviteRoute />);
    await fireEvent.changeText(await screen.findByLabelText('Tu nombre'), 'Lucía');
    await fireEvent.press(screen.getByRole('button', { name: 'Generar código' }));
    await screen.findByText('KLK-4829');
    await fireEvent.press(screen.getByRole('button', { name: 'Compartir por WhatsApp' }));
    expect(share).toHaveBeenCalledWith({
      message:
        'Te invito a entrenar conmigo en Kalk. Tocá el link o poné el código KLK-4829\nhttps://kalk.test/i/KLK4829',
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Copiar link' }));
    await waitFor(() =>
      expect(clipboard.setStringAsync).toHaveBeenCalledWith('https://kalk.test/i/KLK4829'),
    );
    expect(await screen.findByText('Copiado')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Copiar código' }));
    await waitFor(() => expect(clipboard.setStringAsync).toHaveBeenCalledWith('KLK-4829'));
  });

  it('offline: says so and keeps the form', async () => {
    const client = fakeClient({ createInvite: jest.fn(() => fail('offline')) });
    await renderCoach(<InviteRoute />, { client });
    await fireEvent.changeText(await screen.findByLabelText('Tu nombre'), 'Lucía');
    await fireEvent.press(screen.getByRole('button', { name: 'Generar código' }));
    expect(await screen.findByText(/Sin señal\. La invitación necesita internet/)).toBeTruthy();
    expect(screen.queryByText('KLK-4829')).toBeNull();
  });

  it('without an account, offers to create one', async () => {
    const client = fakeClient({ createInvite: jest.fn(() => fail('unauthorized')) });
    await renderCoach(<InviteRoute />, { client });
    await fireEvent.changeText(await screen.findByLabelText('Tu nombre'), 'Lucía');
    await fireEvent.press(screen.getByRole('button', { name: 'Generar código' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Crear cuenta' }));
    expect(router.push).toHaveBeenCalledWith('/cuenta/email');
  });
});

describe('CodeEntry', () => {
  it('masks what is typed and enables «Seguir» only with four characters', async () => {
    await renderCoach(<CodeEntryRoute />);
    const field = screen.getByLabelText('Código de tu profe');
    expect(screen.getByRole('button', { name: 'Seguir' }).props.accessibilityState.disabled).toBe(
      true,
    );
    await fireEvent.changeText(field, '48');
    expect(field.props.value).toBe('KLK-48');
    await fireEvent.changeText(field, 'klk-48');
    await fireEvent.changeText(field, 'KLK-482');
    expect(screen.getByRole('button', { name: 'Seguir' }).props.accessibilityState.disabled).toBe(
      true,
    );
    await fireEvent.changeText(field, 'KLK-4829');
    await fireEvent.press(screen.getByRole('button', { name: 'Seguir' }));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/profe/aceptar',
      params: { codigo: '4829' },
    });
  });
});

describe('AcceptInvite', () => {
  it('shows who invites and what they will see; «Aceptar» sends the consent', async () => {
    routeParams.current = { codigo: '4829' };
    const { client } = await renderCoach(<AcceptInviteRoute />);
    expect(await screen.findByText('Lucía Fernández te invita')).toBeTruthy();
    expect(screen.getByText('Si aceptás, Lucía puede')).toBeTruthy();
    expect(screen.getByText('Ver tus récords, progreso y notas del día')).toBeTruthy();
    expect(screen.getByText('Cambiar tus rutinas: lo tuyo sigue siendo tuyo')).toBeTruthy();
    expect(client.previewInvite).toHaveBeenCalledWith('KLK4829');
    await fireEvent.press(screen.getByRole('button', { name: 'Aceptar' }));
    await waitFor(() => expect(client.acceptInvite).toHaveBeenCalledWith('KLK4829'));
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/profe/mis-profes',
      params: { nuevo: 'Lucía Fernández' },
    });
  });

  it('«No, gracias» rejects the invite and leaves', async () => {
    routeParams.current = { codigo: 'KLK-4829' };
    const { client } = await renderCoach(<AcceptInviteRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'No, gracias' }));
    await waitFor(() => expect(client.rejectInvite).toHaveBeenCalledWith('KLK4829'));
    expect(router.replace).toHaveBeenCalledWith('/perfil');
  });

  it('warns about the coach the student already has, and still lets them accept', async () => {
    routeParams.current = { codigo: '4829' };
    const client = fakeClient({
      listLinks: jest.fn(async () => ok({ asCoach: [], asStudent: [link('c2', 'Martín Gómez')] })),
    });
    await renderCoach(<AcceptInviteRoute />, { client });
    expect(
      await screen.findByText(
        'Ya entrenás con Martín Gómez. Podés tener los dos: cada uno ve tus entrenos y te manda sus programas.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Aceptar' })).toBeTruthy();
  });

  it('an expired or unknown code says nothing about the coach', async () => {
    routeParams.current = { codigo: '4829' };
    const client = fakeClient({ previewInvite: jest.fn(() => fail('not_found')) });
    await renderCoach(<AcceptInviteRoute />, { client });
    expect(await screen.findByText('Esta invitación venció')).toBeTruthy();
    expect(
      screen.getByText('Pedile a quien te invitó que te mande una nueva. Tarda un toque.'),
    ).toBeTruthy();
    expect(screen.queryByText(/Lucía/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Aceptar' })).toBeNull();
  });

  it('a code that cannot be one is the same expired screen, without asking the server', async () => {
    routeParams.current = { codigo: 'hola' };
    const { client } = await renderCoach(<AcceptInviteRoute />);
    expect(await screen.findByText('Esta invitación venció')).toBeTruthy();
    expect(client.previewInvite).not.toHaveBeenCalled();
  });

  it('without a session goes through the account and remembers the code', async () => {
    routeParams.current = { codigo: '4829' };
    const { client } = await renderCoach(<AcceptInviteRoute />, { account: false });
    expect(await screen.findByText('Te invitan a entrenar')).toBeTruthy();
    expect(client.previewInvite).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Crear cuenta para aceptar' }));
    expect(router.push).toHaveBeenCalledWith('/cuenta/email');
    expect(pendingInvite.get()).toBe('4829');
    pendingInvite.clear();
    await fireEvent.press(screen.getByRole('button', { name: 'Ya tengo cuenta' }));
    expect(pendingInvite.get()).toBe('4829');
  });

  it('offline: explains and offers to retry; nothing is accepted', async () => {
    routeParams.current = { codigo: '4829' };
    const client = fakeClient({ previewInvite: jest.fn(() => fail('offline')) });
    await renderCoach(<AcceptInviteRoute />, { client });
    expect(await screen.findByText(/Sin señal\. Para aceptar necesitás internet/)).toBeTruthy();
    expect(client.acceptInvite).not.toHaveBeenCalled();
  });

  it('a refused accept (expired meanwhile) becomes the expired screen', async () => {
    routeParams.current = { codigo: '4829' };
    const client = fakeClient({ acceptInvite: jest.fn(() => fail('not_found')) });
    await renderCoach(<AcceptInviteRoute />, { client });
    await fireEvent.press(await screen.findByRole('button', { name: 'Aceptar' }));
    expect(await screen.findByText('Esta invitación venció')).toBeTruthy();
  });
});

describe('MyCoaches', () => {
  it('lists the two coaches with since when and a «Dejar» each', async () => {
    const client = fakeClient({
      listLinks: jest.fn(async () =>
        ok({
          asCoach: [],
          asStudent: [
            link('c1', 'Lucía Fernández'),
            link('c2', 'Martín Gómez', { consentAt: '2026-11-03T12:00:00.000Z' }),
          ],
        }),
      ),
    });
    await renderCoach(<MyCoachesRoute />, { client });
    expect(await screen.findByText('Lucía Fernández')).toBeTruthy();
    expect(screen.getByText('Martín Gómez')).toBeTruthy();
    expect(screen.getByText('Desde octubre')).toBeTruthy();
    expect(screen.getByText('Desde noviembre')).toBeTruthy();
    expect(screen.getAllByText('Dejar')).toHaveLength(2);
  });

  it('empty: points to the code entry', async () => {
    await renderCoach(<MyCoachesRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Tengo un código' }));
    expect(router.push).toHaveBeenCalledWith('/profe/codigo');
  });

  it('welcomes a coach just accepted with a toast', async () => {
    routeParams.current = { nuevo: 'Lucía Fernández' };
    await renderCoach(<MyCoachesRoute />);
    expect(await screen.findByText('Ahora entrenás con Lucía Fernández')).toBeTruthy();
  });

  it('offline with an earlier answer: shows it as the last one downloaded', async () => {
    const cache = createCoachCache();
    await cache.load('links', () =>
      ok({ asCoach: [], asStudent: [link('c1', 'Lucía Fernández')] }),
    );
    const client = fakeClient({ listLinks: jest.fn(() => fail('offline')) });
    await renderCoach(<MyCoachesRoute />, { client, cache });
    expect(await screen.findByText(/Sin señal\. Esto es lo último que bajamos/)).toBeTruthy();
    expect(screen.getByText('Lucía Fernández')).toBeTruthy();
  });

  it('offline and nothing downloaded: says so, never an empty list', async () => {
    const client = fakeClient({ listLinks: jest.fn(() => fail('offline')) });
    await renderCoach(<MyCoachesRoute />, { client });
    expect(await screen.findByText(/Sin señal\. Tus profes se bajan de internet/)).toBeTruthy();
    expect(screen.queryByText(/Todavía no entrenás/)).toBeNull();
  });
});

// Keeps the mock object referenced for the lint rule about unused imports.
void expoRouterMock;
