import type { CoachFailure, CoachResult, CoachView } from '@gym/core';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useCoach } from './CoachProvider';

export interface CoachLoad<T> {
  /** The last good answer: `view.stale` says whether it is current. Absent until one arrives. */
  view: CoachView<T> | null;
  loading: boolean;
  /** Why the last request failed, when it did and nothing could be shown from before. */
  failure: CoachFailure | null;
  reload: () => void;
}

/**
 * Loads a coach resource through the memory cache (docs/V3-PLAN.md §7): shows the remembered answer
 * at once as stale, asks again, and never presents old data as current (`view.stale`).
 */
export function useCoachLoad<T>(
  key: string,
  fetch: () => Promise<CoachResult<T>>,
  enabled = true,
): CoachLoad<T> {
  const { cache } = useCoach();
  const [view, setView] = useState<CoachView<T> | null>(() => cache.peek<T>(key));
  const [failure, setFailure] = useState<CoachFailure | null>(null);
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const fetchRef = useRef(fetch);
  useEffect(() => {
    fetchRef.current = fetch;
  });

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void cache
      .load(key, () => fetchRef.current())
      .then((result) => {
        if (!alive) return;
        setSettledKey(`${key}#${attempt}`);
        if (result.ok) {
          setView(result.value);
          setFailure(null);
        } else {
          setView(null);
          setFailure(result.reason);
        }
      });
    return () => {
      alive = false;
    };
  }, [cache, key, enabled, attempt]);

  const loading = enabled && settledKey !== `${key}#${attempt}`;
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { view, loading, failure, reload };
}
