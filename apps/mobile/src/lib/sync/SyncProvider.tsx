import type { SyncEngine, SyncSnapshot } from '@gym/core';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';

import { PREVIEW_SYNC } from '../account/previewParams';

/** What the app uses of the engine (a fake with these members is enough in tests). */
export type SyncEngineLike = Pick<
  SyncEngine,
  | 'getSnapshot'
  | 'subscribe'
  | 'start'
  | 'stop'
  | 'onForeground'
  | 'onWorkoutStarted'
  | 'login'
  | 'logout'
  | 'syncNow'
  | 'setPendingAccountGate'
  | 'checkServer'
  | 'markWelcomeSeen'
  | 'acknowledgeMerged'
  | 'downloadWorkout'
  | 'getAccessToken'
>;

interface SyncContextValue {
  engine: SyncEngineLike;
  preview: Partial<SyncSnapshot> | null;
  /** The snapshot right now (not the one of the last render): for event handlers. */
  getSnapshot: () => SyncSnapshot;
}

const IDLE_SNAPSHOT: SyncSnapshot = {
  status: 'todoSubido',
  pending: 0,
  hasAccount: false,
  registroRequerido: false,
  guestWorkoutsUsed: 0,
};

/**
 * What a screen sees outside a `SyncProvider` (a test that renders one screen): an engine that
 * does nothing and a phone with nothing to sync. The app always has the provider (app/_layout).
 */
export const idleSyncEngine: SyncEngineLike = {
  getSnapshot: () => IDLE_SNAPSHOT,
  subscribe: () => () => undefined,
  start: async () => undefined,
  stop: () => undefined,
  onForeground: () => undefined,
  onWorkoutStarted: () => undefined,
  login: async () => undefined,
  logout: async () => ({ loggedOut: false, pending: 0 }),
  syncNow: async () => undefined,
  setPendingAccountGate: async () => undefined,
  checkServer: async () => false,
  markWelcomeSeen: async () => undefined,
  acknowledgeMerged: async () => undefined,
  downloadWorkout: async () => 'alreadyLocal',
  getAccessToken: async () => null,
};

const SyncContext = createContext<SyncContextValue>({
  engine: idleSyncEngine,
  preview: null,
  getSnapshot: () => IDLE_SNAPSHOT,
});

function merge(base: SyncSnapshot, preview: Partial<SyncSnapshot> | null): SyncSnapshot {
  return preview ? { ...base, ...preview } : base;
}

/**
 * Starts the engine with the app (and stops it with it), tells it when the app comes to the
 * foreground and shares it with the screens. `preview` is the web-only fake snapshot
 * (`?guest=`, see lib/account/previewParams.web.ts).
 */
export function SyncProvider({
  engine,
  preview = PREVIEW_SYNC,
  children,
}: {
  engine: SyncEngineLike;
  preview?: Partial<SyncSnapshot> | null;
  children: ReactNode;
}) {
  useEffect(() => {
    engine.start().catch((error: unknown) => {
      console.error('Failed to start the sync engine', error);
    });
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') engine.onForeground();
    });
    return () => {
      subscription.remove();
      engine.stop();
    };
  }, [engine]);

  const getSnapshot = useCallback(() => merge(engine.getSnapshot(), preview), [engine, preview]);
  const value = useMemo(
    () => ({
      engine: preview ? withPreviewLogout(engine, getSnapshot) : engine,
      preview,
      getSnapshot,
    }),
    [engine, preview, getSnapshot],
  );
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

/**
 * Web preview only (a fake snapshot is set): the real engine has no account, so its `logout` would
 * report nothing to do. This one answers from the fake snapshot, so the "Quedan N cambios sin
 * subir" warning of Cuenta can be looked at; the forced one reports the wipe without doing it.
 */
function withPreviewLogout(engine: SyncEngineLike, read: () => SyncSnapshot): SyncEngineLike {
  const bound = {} as Record<string, unknown>;
  for (const key of Object.keys(idleSyncEngine) as (keyof SyncEngineLike)[]) {
    const member = engine[key] as unknown;
    bound[key] = typeof member === 'function' ? member.bind(engine) : member;
  }
  return {
    ...(bound as unknown as SyncEngineLike),
    logout: async (options) => {
      const pending = read().pending;
      return options?.force || pending === 0
        ? { loggedOut: true, pending: 0 }
        : { loggedOut: false, pending };
    },
  };
}

function useSync(): SyncContextValue {
  return useContext(SyncContext);
}

export function useSyncEngine(): SyncEngineLike {
  return useSync().engine;
}

/** Reads the current snapshot inside an event handler (the one of the render may be stale). */
export function useReadSnapshot(): () => SyncSnapshot {
  return useSync().getSnapshot;
}

/** The sync snapshot, re-rendering when it changes. */
export function useSyncSnapshot(): SyncSnapshot {
  const { engine, preview } = useSync();
  const subscribe = useCallback((listener: () => void) => engine.subscribe(listener), [engine]);
  const read = useCallback(() => engine.getSnapshot(), [engine]);
  const base = useSyncExternalStore(subscribe, read);
  return useMemo(() => merge(base, preview), [base, preview]);
}
