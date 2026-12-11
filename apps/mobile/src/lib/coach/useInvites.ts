import type { CoachFailure, CoachInvite } from '@gym/core';
import { useCallback, useState } from 'react';

import { useCoach } from './CoachProvider';
import { useCoachLoad } from './useCoachLoad';

/** The coach's invites (cached, stale-aware) plus «Renovar» and cancelling a pending one. */
export function useInvites() {
  const { client, cache } = useCoach();
  const load = useCoachLoad('invites', () => client.listInvites());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionFailure, setActionFailure] = useState<CoachFailure | null>(null);
  const { reload } = load;

  const renew = useCallback(
    async (invite: CoachInvite) => {
      setBusyId(invite.id);
      setActionFailure(null);
      const result = await client.renewInvite(invite.id);
      setBusyId(null);
      if (!result.ok) return setActionFailure(result.reason);
      cache.invalidate('invites');
      reload();
    },
    [client, cache, reload],
  );

  const cancel = useCallback(
    async (invite: CoachInvite) => {
      setActionFailure(null);
      const result = await client.cancelInvite(invite.id);
      // Already gone is as good as cancelled.
      if (!result.ok && result.reason !== 'not_found') setActionFailure(result.reason);
      cache.invalidate('invites');
      reload();
    },
    [client, cache, reload],
  );

  return {
    ...load,
    invites: load.view?.data.invites ?? null,
    busyId,
    actionFailure,
    renew,
    cancel,
  };
}
