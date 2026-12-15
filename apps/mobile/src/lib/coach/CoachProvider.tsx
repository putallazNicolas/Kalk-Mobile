import {
  createCoachCache,
  createCoachClient,
  type CoachCache,
  type CoachClient,
  type CoachResult,
} from '@gym/core';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Platform } from 'react-native';

import { useRepositories } from '../../data/DataProvider';
import { transportFetch } from '../account/authClient';
import { API_URL } from '../account/config';
import { PREVIEW_COACH } from '../account/previewParams';
import { markSessionExpired } from '../panel/sessionExpired';
import type { SyncEngineLike } from '../sync/SyncProvider';
import { clearCoachMemory } from './cutNotice';
import { guardUnauthorized } from './guardUnauthorized';
import { createPreviewCoachClient } from './previewClient';

interface CoachContextValue {
  client: CoachClient;
  cache: CoachCache;
  /** `Settings.coachMode`: the fifth tab and the coach side of Perfil. */
  coachMode: boolean;
  setCoachMode: (value: boolean) => Promise<void>;
}

const offline = (): Promise<CoachResult<never>> =>
  Promise.resolve({ ok: false, reason: 'unauthorized' });

/** What a screen sees outside a `CoachProvider` (a test of an unrelated screen): no session, no coach. */
const NO_CLIENT = new Proxy({} as CoachClient, { get: () => offline });

const CoachContext = createContext<CoachContextValue>({
  client: NO_CLIENT,
  cache: createCoachCache(),
  coachMode: false,
  setCoachMode: async () => undefined,
});

/**
 * Shares the coach client (over the engine's session and refresh), its memory cache and the coach
 * mode setting. Pass `client` / `cache` in tests (or the web preview fakes the API with `?coach=`).
 */
export function CoachProvider({
  engine,
  client,
  cache,
  children,
}: {
  engine: Pick<SyncEngineLike, 'getAccessToken' | 'subscribe' | 'getSnapshot'>;
  client?: CoachClient;
  cache?: CoachCache;
  children: ReactNode;
}) {
  const repos = useRepositories();
  const [coachMode, setMode] = useState(PREVIEW_COACH !== null && PREVIEW_COACH !== 'alumno');

  const value = useMemo(() => {
    const realCache = cache ?? createCoachCache();
    const base =
      client ??
      (PREVIEW_COACH === null
        ? createCoachClient({ baseUrl: API_URL, fetch: transportFetch }, (force) =>
            engine.getAccessToken(force),
          )
        : createPreviewCoachClient(PREVIEW_COACH));
    // The web panel shows «Tu sesión venció» when a call is refused for good. Asked again first: another
    // refresh may have worked in the meantime, and only a dead session (no token) counts.
    const realClient =
      Platform.OS === 'web'
        ? guardUnauthorized(base, () => {
            void engine.getAccessToken().then(
              (token) => {
                if (token === null) markSessionExpired();
              },
              () => undefined,
            );
          })
        : base;
    return { client: realClient, cache: realCache };
  }, [engine, client, cache]);

  // The coach mode belongs to the account: the phone shows what the settings row says, read again each
  // time the engine reports (login bootstrap, a pull, the sign-out wipe), never what an earlier account left.
  useEffect(() => {
    let alive = true;
    let hadAccount = engine.getSnapshot().hasAccount;
    const reread = () =>
      void repos.settings.get().then(
        (settings) => {
          if (alive && PREVIEW_COACH === null) setMode(settings.coachMode);
        },
        () => undefined,
      );
    // A phone without an account (signed out, or the app was closed after the wipe) has no coach memory.
    if (!hadAccount && PREVIEW_COACH === null) void clearCoachMemory();
    reread();
    const off = engine.subscribe(() => {
      const hasAccount = engine.getSnapshot().hasAccount;
      if (hasAccount !== hadAccount) {
        // Signed out or in: nothing cached or remembered about coaches belongs to the next account.
        value.cache.clear();
        if (!hasAccount) {
          if (PREVIEW_COACH === null) setMode(false);
          void clearCoachMemory();
        }
        hadAccount = hasAccount;
      }
      reread();
    });
    return () => {
      alive = false;
      off();
    };
  }, [repos, engine, value.cache]);

  const setCoachMode = useCallback(
    async (next: boolean) => {
      await repos.settings.update({ coachMode: next });
      setMode(next);
    },
    [repos],
  );

  const full = useMemo(
    () => ({ ...value, coachMode, setCoachMode }),
    [value, coachMode, setCoachMode],
  );
  return <CoachContext.Provider value={full}>{children}</CoachContext.Provider>;
}

export function useCoach(): CoachContextValue {
  return useContext(CoachContext);
}
