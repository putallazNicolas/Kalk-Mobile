import { useEffect, useState } from 'react';

import { useCoach } from './CoachProvider';
import { dismissNotice, pendingNotice, reconcileCoaches, type KnownCoach } from './cutNotice';
import { useCoachLoad } from './useCoachLoad';

/**
 * The one-time «X dejó de ser tu profe» of Rutinas (design/S12 P9): compares the coaches the server
 * lists now with the ones this phone remembers. A stale list never decides anything (it may be old).
 */
export function useCutNotice(enabled: boolean): {
  coaches: KnownCoach[];
  dismiss: () => void;
} {
  const { client } = useCoach();
  const links = useCoachLoad('links', () => client.listLinks(), enabled);
  const [coaches, setCoaches] = useState<KnownCoach[]>([]);
  const view = links.view;

  useEffect(() => {
    let alive = true;
    const run = view && !view.stale ? reconcileCoaches(view.data.asStudent) : pendingNotice();
    void run.then((list) => {
      if (alive) setCoaches(list);
    });
    return () => {
      alive = false;
    };
  }, [view]);

  return {
    coaches,
    dismiss: () => {
      setCoaches([]);
      void dismissNotice();
    },
  };
}
