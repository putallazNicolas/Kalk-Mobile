import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import {
  COMMENT_MAX_LENGTH,
  createCoachCache,
  createDomainServices,
  type CoachFailure,
  type Repositories,
  type WorkoutComment,
} from '@gym/core';
import { act, fireEvent, renderHook, screen } from '@testing-library/react-native';
import { Profiler } from 'react';
import { Keyboard, type KeyboardEvent, type KeyboardEventName } from 'react-native';

import HoyScreen from '../app/(tabs)/index';
import ResumenScreen from '../app/resumen/[workoutId]';
import { CommentBubble, CommentComposer, fieldLines } from '../components/coach/CommentComposer';
import { ConfirmHost } from '../components/ConfirmDialog';
import { DataProvider } from '../data/DataProvider';
import { CoachProvider } from '../lib/coach/CoachProvider';
import { timeAgo } from '../lib/coach/timeAgo';
import { coachWorkoutKey, useWorkoutComments } from '../lib/coach/useWorkoutComments';
import { idleSyncEngine } from '../lib/sync/SyncProvider';

import {
  assignedBy,
  createInMemoryRepositories,
  fakeCoachClient,
  makeRoutine,
  renderWith,
  settle,
} from './assignHarness';
import { routeParams } from './routerMock';

jest.mock(
  'expo-router',
  () => (jest.requireActual('./routerMock') as typeof import('./routerMock')).expoRouterMock,
);

const LUCIA = { id: 'coach-1', name: 'Lucía Fernández' };
const MARTIN = { id: 'coach-2', name: 'Martín Gómez' };

function comment(over: Partial<WorkoutComment> & Pick<WorkoutComment, 'id' | 'workoutId'>) {
  const at = new Date(Date.now() - 20 * 60_000).toISOString();
  return {
    authorId: LUCIA.id,
    authorName: LUCIA.name,
    text: 'Muy buena la sentadilla de hoy.',
    createdAt: at,
    updatedAt: at,
    ...over,
  } satisfies WorkoutComment;
}

/** A finished workout of Lucía's program, plus its id. */
async function finishedWorkout(repos: Repositories): Promise<string> {
  const routine = await makeRoutine(repos, 'Fuerza 4 días');
  await assignedBy(repos, LUCIA, routine);
  const services = createDomainServices(repos);
  const detail = await repos.routines.getById(routine);
  const started = await services.startWorkoutFromDay(detail!.days[0]!.id);
  await services.finishWorkout(started.id);
  return started.id;
}

describe('timeAgo', () => {
  const now = Date.parse('2026-12-11T12:00:00Z');
  const ago = (ms: number) => timeAgo(new Date(now - ms).toISOString(), now);
  it('says it in the way people do', () => {
    expect(ago(10_000)).toBe('recién');
    expect(ago(20 * 60_000)).toBe('hace 20 min');
    expect(ago(3 * 3_600_000)).toBe('hace 3 h');
    expect(ago(30 * 3_600_000)).toBe('ayer');
    expect(ago(3 * 86_400_000)).toBe('hace 3 días');
  });
});

describe('the student sees the comments of the coach', () => {
  it('shows «Nuevo» once, marks it read, and orders two coaches comments', async () => {
    const repos = createInMemoryRepositories();
    const id = await finishedWorkout(repos);
    const t0 = Date.now();
    await repos.comments.upsertFromSync(
      comment({
        id: 'c2',
        workoutId: id,
        authorId: MARTIN.id,
        authorName: MARTIN.name,
        text: 'Y cuidá la respiración.',
        createdAt: new Date(t0 - 5 * 60_000).toISOString(),
        updatedAt: new Date(t0 - 5 * 60_000).toISOString(),
      }),
    );
    await repos.comments.upsertFromSync(
      comment({
        id: 'c1',
        workoutId: id,
        createdAt: new Date(t0 - 20 * 60_000).toISOString(),
        updatedAt: new Date(t0 - 20 * 60_000).toISOString(),
      }),
    );
    routeParams.current = { workoutId: id };
    await renderWith(repos, <ResumenScreen />);
    await screen.findByText('Comentarios de tus profes');
    expect(screen.getAllByText('Nuevo')).toHaveLength(2);
    const text = screen.getAllByLabelText(/^Comentario de /).map((n) => n.props.accessibilityLabel);
    expect(text[0]).toMatch(/^Comentario de Lucía, hace 20 min, nuevo/);
    expect(text[1]).toMatch(/^Comentario de Martín, hace 5 min, nuevo/);
    // Shown means read.
    const stored = await repos.comments.listByWorkout(id);
    expect(stored.every((c) => c.readAt !== undefined)).toBe(true);
  });

  it('a comment already read has no «Nuevo»', async () => {
    const repos = createInMemoryRepositories();
    const id = await finishedWorkout(repos);
    await repos.comments.upsertFromSync(
      comment({ id: 'c1', workoutId: id, readAt: new Date().toISOString() }),
    );
    routeParams.current = { workoutId: id };
    await renderWith(repos, <ResumenScreen />);
    await screen.findByText('Comentario de tu profe');
    expect(screen.queryByText('Nuevo')).toBeNull();
  });

  it('a comment that arrives while the screen is open shows up with «Nuevo»', async () => {
    const intervals = jest.spyOn(globalThis, 'setInterval');
    const repos = createInMemoryRepositories();
    const id = await finishedWorkout(repos);
    routeParams.current = { workoutId: id };
    await renderWith(repos, <ResumenScreen />);
    expect(screen.queryByText('Nuevo')).toBeNull();
    await repos.comments.upsertFromSync(comment({ id: 'late', workoutId: id }));
    // The screen looks again every 15 s: run that tick.
    const tick = intervals.mock.calls.find(([, ms]) => ms === 15_000)![0] as () => void;
    await act(async () => tick());
    await settle();
    expect(await screen.findByText('Nuevo')).toBeTruthy();
    expect(screen.queryByText(/lo va a ver/)).toBeNull();
    intervals.mockRestore();
  });

  it('right after finishing, says the coach will see it', async () => {
    const repos = createInMemoryRepositories();
    const id = await finishedWorkout(repos);
    routeParams.current = { workoutId: id };
    await renderWith(repos, <ResumenScreen />);
    expect(
      await screen.findByText('Lucía lo va a ver cuando suba. Si te comenta, te avisamos.'),
    ).toBeTruthy();
  });

  it('Hoy marks the workout with «Lucía comentó» until it is opened', async () => {
    const repos = createInMemoryRepositories();
    const id = await finishedWorkout(repos);
    await repos.comments.upsertFromSync(comment({ id: 'c1', workoutId: id }));
    await renderWith(repos, <HoyScreen />);
    expect(await screen.findByText('Lucía comentó')).toBeTruthy();
    await repos.comments.markRead('c1');
    await renderWith(repos, <HoyScreen />);
    expect(screen.queryByText('Lucía comentó')).toBeNull();
  });

  it('Hoy names both coaches', async () => {
    const repos = createInMemoryRepositories();
    const id = await finishedWorkout(repos);
    await repos.comments.upsertFromSync(comment({ id: 'c1', workoutId: id }));
    await repos.comments.upsertFromSync(
      comment({ id: 'c2', workoutId: id, authorId: MARTIN.id, authorName: MARTIN.name }),
    );
    await renderWith(repos, <HoyScreen />);
    expect(await screen.findByText('Lucía y Martín comentaron')).toBeTruthy();
  });
});

describe('CommentComposer', () => {
  const handlers = new Map<KeyboardEventName, (e: KeyboardEvent) => void>();
  beforeEach(() => {
    handlers.clear();
    jest.spyOn(Keyboard, 'addListener').mockImplementation((name, handler) => {
      handlers.set(name, handler as (e: KeyboardEvent) => void);
      return { remove: () => handlers.delete(name) } as ReturnType<typeof Keyboard.addListener>;
    });
  });
  const barStyle = () => {
    const field = screen.getByTestId('comment-field');
    let node = field.parent;
    while (node && !node.props.style) node = node.parent;
    // The bar is the grandparent of the field: row → bar.
    const bar = field.parent!.parent!.parent!;
    return Object.assign({}, ...[bar.props.style].flat(3).filter(Boolean)) as {
      paddingBottom: number;
    };
  };
  const type = (text: string) => fireEvent.changeText(screen.getByTestId('comment-field'), text);
  const sendButton = () => screen.getByLabelText('Enviar comentario');
  const ui = (onSend: (t: string) => Promise<CoachFailure | null>, offline = false) =>
    renderWith(createInMemoryRepositories(), <CommentComposer onSend={onSend} offline={offline} />);

  it('sits above the keyboard and goes back down when it closes', async () => {
    await ui(async () => null);
    const closed = barStyle().paddingBottom;
    expect(closed).toBe(34);
    await act(() =>
      handlers.get('keyboardWillChangeFrame')?.({
        duration: 0,
        easing: 'keyboard',
        endCoordinates: { screenX: 0, screenY: 516, width: 393, height: 336 },
      }),
    );
    expect(barStyle().paddingBottom).toBe(336 + 12);
    await act(() => handlers.get('keyboardWillHide')?.({} as KeyboardEvent));
    expect(barStyle().paddingBottom).toBe(closed);
  });

  it('with a long comment, the keyboard open and the field at 5 lines, the bar stays above it', async () => {
    await ui(async () => null);
    await act(() =>
      handlers.get('keyboardWillChangeFrame')?.({
        duration: 0,
        easing: 'keyboard',
        endCoordinates: { screenX: 0, screenY: 516, width: 393, height: 336 },
      }),
    );
    await type('línea larga '.repeat(60));
    await fireEvent(screen.getByTestId('comment-field'), 'contentSizeChange', {
      nativeEvent: { contentSize: { width: 300, height: 600 } },
    });
    expect(barStyle().paddingBottom).toBe(336 + 12);
    const field = screen.getByTestId('comment-field');
    expect([field.props.style].flat(3).some((s: { height?: number }) => s?.height === 110)).toBe(
      true,
    );
    expect(field.props.scrollEnabled).toBe(true);
  });

  it('grows with the text up to 5 lines (110 of text) and scrolls only then', async () => {
    await ui(async () => null);
    const field = () => screen.getByTestId('comment-field');
    const height = () =>
      Object.assign({}, ...[field().props.style].flat(3).filter(Boolean)).height as number;
    const content = (h: number) =>
      fireEvent(field(), 'contentSizeChange', {
        nativeEvent: { contentSize: { width: 300, height: h } },
      });
    expect(height()).toBe(22);
    await content(22);
    expect(height()).toBe(22);
    await content(66);
    expect(height()).toBe(66);
    expect(field().props.scrollEnabled).toBe(false);
    // Exactly 5 lines still does not scroll: no flip of scrollEnabled at the boundary.
    await content(110);
    expect(height()).toBe(110);
    expect(field().props.scrollEnabled).toBe(false);
    await content(400);
    expect(height()).toBe(110);
    expect(field().props.scrollEnabled).toBe(true);
  });

  it('does not re-render again and again for sub-pixel or repeated content sizes (no jitter)', async () => {
    let commits = 0;
    await renderWith(
      createInMemoryRepositories(),
      <Profiler id="composer" onRender={() => (commits += 1)}>
        <CommentComposer onSend={async () => null} />
      </Profiler>,
    );
    const field = screen.getByTestId('comment-field');
    const content = (h: number) =>
      fireEvent(field, 'contentSizeChange', {
        nativeEvent: { contentSize: { width: 300, height: h } },
      });
    await content(66);
    const settled = commits;
    // The input echoing its size back ± half a pixel, as a layout feedback would.
    for (let i = 0; i < 20; i++) await content(i % 2 === 0 ? 66.5 : 65.5);
    // React may render once more before it bails out; 20 echoes must not be 20 renders.
    expect(commits - settled).toBeLessThanOrEqual(1);
    expect(fieldLines(66.5)).toBe(fieldLines(65.5));
  });

  it('takes 1.000 characters at most', async () => {
    const onSend = jest.fn(async (_t: string) => null);
    await ui(onSend);
    expect(screen.getByTestId('comment-field').props.maxLength).toBe(COMMENT_MAX_LENGTH);
    await type('a'.repeat(COMMENT_MAX_LENGTH + 50));
    await fireEvent.press(sendButton());
    await settle();
    expect(onSend.mock.calls[0]![0]).toHaveLength(COMMENT_MAX_LENGTH);
  });

  it('is disabled without text and sends the trimmed draft, then clears it', async () => {
    const onSend = jest.fn(async (_t: string) => null);
    await ui(onSend);
    expect(sendButton()).toBeDisabled();
    await type('   ');
    expect(sendButton()).toBeDisabled();
    await type('  Bien ahí.  ');
    expect(sendButton()).toBeEnabled();
    await fireEvent.press(sendButton());
    await settle();
    expect(onSend).toHaveBeenCalledWith('Bien ahí.');
    expect(screen.getByTestId('comment-field').props.value).toBe('');
  });

  it('keeps the draft and says so when the send fails offline', async () => {
    const onSend = jest.fn(async (_t: string): Promise<CoachFailure | null> => 'offline');
    await ui(onSend);
    await type('Sigamos así.');
    await fireEvent.press(sendButton());
    await settle();
    expect(screen.getByTestId('comment-field').props.value).toBe('Sigamos así.');
    expect(screen.getByText(/Sin señal: no se envió/)).toBeTruthy();
    // Typing again clears the notice; the draft is still there to retry.
    await type('Sigamos así!');
    expect(screen.queryByText(/Sin señal/)).toBeNull();
  });

  it('known to be offline: says it, does not try and keeps what was typed', async () => {
    const onSend = jest.fn(async (_t: string) => null);
    await ui(onSend, true);
    await type('Para después.');
    expect(screen.getByText(/Sin señal: no se envió/)).toBeTruthy();
    expect(sendButton()).toBeDisabled();
    await fireEvent.press(sendButton());
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByTestId('comment-field').props.value).toBe('Para después.');
  });
});

describe('CommentBubble', () => {
  it('asks before deleting on a long press', async () => {
    const onDelete = jest.fn();
    const at = new Date().toISOString();
    await renderWith(
      createInMemoryRepositories(),
      <>
        <CommentBubble
          comment={{ text: 'Bien.', createdAt: at, updatedAt: at }}
          nowMs={Date.now()}
          onDelete={onDelete}
        />
        <ConfirmHost />
      </>,
    );
    await fireEvent(screen.getByText('Bien.'), 'longPress');
    expect(await screen.findByText('¿Borrar el comentario?')).toBeTruthy();
    expect(onDelete).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText('Borrar'));
    await settle();
    expect(onDelete).toHaveBeenCalledTimes(1);
  });
});

describe('useWorkoutComments', () => {
  const stored = (id: string, text: string): WorkoutComment =>
    comment({ id, workoutId: 'w1', text });

  async function setup(overrides: Parameters<typeof fakeCoachClient>[0]) {
    const client = fakeCoachClient(overrides);
    const cache = createCoachCache();
    const invalidate = jest.spyOn(cache, 'invalidate');
    const initial = [stored('c1', 'Uno')];
    const hook = await renderHook(() => useWorkoutComments('s1', 'w1', initial), {
      wrapper: ({ children }) => (
        <DataProvider repositories={createInMemoryRepositories()}>
          <CoachProvider engine={idleSyncEngine} client={client} cache={cache}>
            {children}
          </CoachProvider>
        </DataProvider>
      ),
    });
    return { hook, invalidate };
  }

  it('creates, edits and deletes through the client and drops the cached detail', async () => {
    const created = stored('c2', 'Dos');
    const { hook, invalidate } = await setup({
      createComment: jest.fn(async () => ({ ok: true as const, value: { comment: created } })),
      editComment: jest.fn(async () => ({
        ok: true as const,
        value: { comment: { ...created, text: 'Dos bis' } },
      })),
      deleteComment: jest.fn(async () => ({ ok: true as const, value: undefined })),
    } as never);
    expect(coachWorkoutKey('s1', 'w1')).toBe('workout:s1:w1');
    let res: CoachFailure | null = 'error';
    await act(async () => {
      res = await hook.result.current.send('Dos');
    });
    expect(res).toBeNull();
    expect(hook.result.current.comments.map((c) => c.text)).toEqual(['Uno', 'Dos']);
    await act(async () => {
      await hook.result.current.edit('c2', 'Dos bis');
    });
    expect(hook.result.current.comments.map((c) => c.text)).toEqual(['Uno', 'Dos bis']);
    await act(async () => {
      await hook.result.current.remove('c1');
    });
    expect(hook.result.current.comments.map((c) => c.text)).toEqual(['Dos bis']);
    expect(invalidate).toHaveBeenCalledTimes(3);
    expect(invalidate).toHaveBeenCalledWith('workout:s1:w1');
  });

  it('a failed write changes nothing and answers why', async () => {
    const { hook, invalidate } = await setup({
      createComment: jest.fn(async () => ({ ok: false as const, reason: 'offline' as const })),
    } as never);
    let res: CoachFailure | null = null;
    await act(async () => {
      res = await hook.result.current.send('Dos');
    });
    expect(res).toBe('offline');
    expect(hook.result.current.comments).toHaveLength(1);
    expect(invalidate).not.toHaveBeenCalled();
  });
});
