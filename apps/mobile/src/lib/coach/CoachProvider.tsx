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

import { useRepositories } from '../../data/DataProvider';
import { transportFetch } from '../account/authClient';
import { API_URL } from '../account/config';
import { PREVIEW_COACH } from '../account/previewParams';
import type { SyncEngineLike } from '../sync/SyncProvider';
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
  engine: Pick<SyncEngineLike, 'getAccessToken'>;
  client?: CoachClient;
  cache?: CoachCache;
  children: ReactNode;
}) {
  const repos = useRepositories();
  const [coachMode, setMode] = useState(PREVIEW_COACH !== null && PREVIEW_COACH !== 'alumno');

  const value = useMemo(() => {
    const realCache = cache ?? createCoachCache();
    const realClient =
      client ??
      (PREVIEW_COACH === null
        ? createCoachClient({ baseUrl: API_URL, fetch: transportFetch }, (force) =>
            engine.getAccessToken(force),
          )
        : createPreviewCoachClient(PREVIEW_COACH));
    return { client: realClient, cache: realCache };
  }, [engine, client, cache]);

  useEffect(() => {
    let alive = true;
    void repos.settings.get().then(
      (settings) => {
        if (alive && PREVIEW_COACH === null) setMode(settings.coachMode);
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [repos]);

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
