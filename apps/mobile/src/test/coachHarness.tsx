import { jest } from '@jest/globals';
import {
  createCoachCache,
  createInMemoryRepositories,
  type CoachCache,
  type CoachClient,
  type CoachInvite,
  type CoachLink,
  type CoachResult,
  type CoachStudent,
  type CoachStudentExercise,
  type CoachStudentRecord,
  type CoachStudentRoutine,
  type CoachWorkoutItem,
  type CoachWorkoutsResponse,
  type ProgramAssignment,
  type SyncSnapshot,
} from '@gym/core';
import { render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { DataProvider } from '../data/DataProvider';
import { CoachProvider } from '../lib/coach/CoachProvider';
import { idleSyncEngine, SyncProvider } from '../lib/sync/SyncProvider';

export const ok = <T,>(value: T): Promise<CoachResult<T>> => Promise.resolve({ ok: true, value });
export const fail = <T,>(
  reason: 'offline' | 'not_found' | 'unauthorized' | 'rate_limited' | 'error',
) => Promise.resolve({ ok: false, reason } as CoachResult<T>);

export const HOUR = 3_600_000;

export function invite(over: Partial<CoachInvite> = {}): CoachInvite {
  return {
    id: 'i1',
    label: 'Juan Pérez',
    code: 'KLK-4829',
    url: 'https://kalk.test/i/KLK4829',
    status: 'pending',
    expiresAt: new Date(Date.now() + 18 * HOUR).toISOString(),
    createdAt: new Date().toISOString(),
    ...over,
  };
}

export function link(id: string, name: string, over: Partial<CoachLink> = {}): CoachLink {
  return {
    id,
    status: 'active',
    createdAt: '2026-10-08T12:00:00.000Z',
    consentAt: '2026-10-08T12:00:00.000Z',
    other: { userId: id, displayName: name, email: `${id}@mail.com` },
    ...over,
  };
}

export function student(id: string, name: string, over: Partial<CoachStudent> = {}): CoachStudent {
  return {
    userId: id,
    displayName: name,
    email: `${id}@mail.com`,
    linkId: `l-${id}`,
    linkedAt: '2026-10-08T12:00:00.000Z',
    workoutsSince: 0,
    ...over,
  };
}

/** A coach client whose every call is a jest mock (override what a test needs). */
export function fakeClient(over: { [K in keyof CoachClient]?: unknown } = {}): CoachClient {
  const base = {
    getProfile: jest.fn(async () => ok({ displayName: null as string | null })),
    setProfile: jest.fn(async (displayName: string) => ok({ displayName })),
    createInvite: jest.fn(async () =>
      ok(invite({ expiresAt: new Date(Date.now() + 24 * HOUR).toISOString() })),
    ),
    listInvites: jest.fn(async () => ok({ invites: [] as CoachInvite[] })),
    renewInvite: jest.fn(async () => ok(invite({ id: 'i9' }))),
    cancelInvite: jest.fn(async () => ok(undefined)),
    previewInvite: jest.fn(async () =>
      ok({ coach: { displayName: 'Lucía Fernández' }, expiresAt: new Date().toISOString() }),
    ),
    acceptInvite: jest.fn(async () => ok({ link: link('l1', 'Lucía Fernández') })),
    rejectInvite: jest.fn(async () => ok(undefined)),
    listLinks: jest.fn(async () =>
      ok({ asCoach: [] as CoachLink[], asStudent: [] as CoachLink[] }),
    ),
    cutLink: jest.fn(async () => ok(undefined)),
    markWorkoutSeen: jest.fn(async (_id: string, at: string) => ok({ lastSeenWorkoutAt: at })),
    students: jest.fn(async () => ok({ students: [] as CoachStudent[] })),
    routines: jest.fn(async () => ok({ routines: [] as CoachStudentRoutine[] })),
    exercises: jest.fn(async () => ok({ exercises: [] as CoachStudentExercise[] })),
    records: jest.fn(async () => ok({ records: [] as CoachStudentRecord[] })),
    listAssignments: jest.fn(async () => ok({ assignments: [] as ProgramAssignment[] })),
    workouts: jest.fn(async () =>
      ok({ workouts: [] as CoachWorkoutItem[], hasMore: false } as CoachWorkoutsResponse),
    ),
  };
  return { ...base, ...over } as unknown as CoachClient;
}

export async function renderCoach(
  ui: ReactElement,
  options: {
    client?: CoachClient;
    cache?: CoachCache;
    account?: boolean;
    snapshot?: Partial<SyncSnapshot>;
    /** Runs on the in-memory repositories before anything is drawn (seed a routine, say). */
    setup?: (repos: ReturnType<typeof createInMemoryRepositories>) => Promise<void>;
  } = {},
) {
  const client = options.client ?? fakeClient();
  const cache = options.cache ?? createCoachCache();
  const repos = createInMemoryRepositories({ seed: false });
  await options.setup?.(repos);
  // The coach side reads the same account state the SyncProvider preview shows.
  const hasAccount = options.account ?? true;
  const engine = {
    ...idleSyncEngine,
    getSnapshot: () => ({ ...idleSyncEngine.getSnapshot(), hasAccount }),
  };
  await render(
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 393, height: 852 },
          insets: { top: 59, left: 0, right: 0, bottom: 34 },
        }}
      >
        <DataProvider repositories={repos}>
          <SyncProvider
            engine={idleSyncEngine}
            preview={{ hasAccount: options.account ?? true, ...options.snapshot }}
          >
            <CoachProvider engine={engine} client={client} cache={cache}>
              {ui}
            </CoachProvider>
          </SyncProvider>
        </DataProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
  return { client, cache, repos };
}
