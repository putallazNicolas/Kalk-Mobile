import { jest } from '@jest/globals';
import {
  createInMemoryRepositories,
  type CoachClient,
  type CoachResult,
  type ID,
  type Repositories,
} from '@gym/core';
import { act, render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { DataProvider } from '../data/DataProvider';
import { CoachProvider } from '../lib/coach/CoachProvider';
import { idleSyncEngine } from '../lib/sync/SyncProvider';

const METRICS = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};

export const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));

/** A coach client whose every method answers "error" unless the test overrides it. */
export function fakeCoachClient(overrides: Partial<CoachClient> = {}): CoachClient {
  const fail = async (): Promise<CoachResult<never>> => ({ ok: false, reason: 'error' });
  const names = [
    'setProfile',
    'createInvite',
    'listInvites',
    'renewInvite',
    'cancelInvite',
    'previewInvite',
    'acceptInvite',
    'rejectInvite',
    'listLinks',
    'cutLink',
    'assign',
    'listAssignments',
    'getAssignment',
    'updateAssignment',
    'deleteAssignment',
    'students',
    'workouts',
    'workout',
    'routines',
    'exercises',
    'records',
    'progress',
    'createComment',
    'editComment',
    'deleteComment',
    'markWorkoutSeen',
  ] as const;
  const base = Object.fromEntries(names.map((n) => [n, jest.fn(fail)])) as unknown as CoachClient;
  return { ...base, ...overrides };
}

export async function renderWith(repos: Repositories, ui: ReactElement, client?: CoachClient) {
  const tree = (
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <DataProvider repositories={repos}>
          {client ? (
            <CoachProvider engine={idleSyncEngine} client={client}>
              {ui}
            </CoachProvider>
          ) : (
            ui
          )}
        </DataProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
  await render(tree);
  await settle();
}

/** Makes `routineIds` programs of the coach (authorId ≠ owner), as a pull would leave them. */
export async function assignedBy(
  repos: Repositories,
  coach: { id: ID; name: string },
  ...routineIds: ID[]
): Promise<void> {
  const snapshot = await repos.backup.snapshot();
  await repos.backup.restore({
    ...snapshot,
    routines: snapshot.routines.map((r) =>
      routineIds.includes(r.id) ? { ...r, authorId: coach.id, authorName: coach.name } : r,
    ),
  });
}

/** A routine with `days` days of one exercise each (squat, 3 × 5 at 100 kg on the first set). */
export async function makeRoutine(repos: Repositories, name: string, days = 2): Promise<ID> {
  const routine = await repos.routines.create({ name });
  for (let i = 0; i < days; i++) {
    const day = await repos.routines.addDay(routine.id, { name: `Día ${i + 1}` });
    await repos.routines.addPlannedExercises(day.id, [
      {
        exerciseId: 'seed-squat',
        plannedSets: [
          { reps: '5', weightKg: 100 },
          { reps: '5', weightKg: 100 },
          { reps: '5', weightKg: 100 },
        ],
      },
    ]);
  }
  return routine.id;
}

export { createInMemoryRepositories };
