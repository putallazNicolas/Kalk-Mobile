import { createCoachClient, type CoachClient } from '@gym/core';
import { createContext, useContext, useMemo, type ReactNode } from 'react';

import { API_URL } from '../account/config';
import { transportFetch } from '../account/authClient';
import { useSyncEngine } from '../sync/SyncProvider';

import { previewCoachClient } from './preview';

const CoachClientContext = createContext<CoachClient | null>(null);

/** Gives a screen (or a test) a specific coach client instead of the one of the app. */
export function CoachClientProvider({
  client,
  children,
}: {
  client: CoachClient;
  children: ReactNode;
}) {
  return <CoachClientContext.Provider value={client}>{children}</CoachClientContext.Provider>;
}

/**
 * The coach client of the app: the API at `EXPO_PUBLIC_API_URL`, with the session (and its refresh)
 * of the sync engine. A `CoachClientProvider` above replaces it.
 */
export function useCoachClient(): CoachClient {
  const injected = useContext(CoachClientContext);
  const engine = useSyncEngine();
  return useMemo(
    () =>
      injected ??
      previewCoachClient ??
      createCoachClient({ baseUrl: API_URL, fetch: transportFetch }, (force) =>
        engine.getAccessToken(force),
      ),
    [injected, engine],
  );
}
