import type { CoachFailure, CoachInvite } from '@gym/core';
import { useEffect, useState } from 'react';

import { useCoach } from './CoachProvider';

/**
 * The rules of «Invitar alumno» (design/S12 P2), shared with the panel's dialog: the coach's own
 * name is asked only when the server has none, the student's name is optional, and one call makes
 * a single-person code that lasts 24 hours.
 */
export function useInviteFlow() {
  const { client, cache } = useCoach();
  const [label, setLabel] = useState('');
  const [myName, setMyName] = useState('');
  const [knownName, setKnownName] = useState<string | null | undefined>(undefined);
  const [invite, setInvite] = useState<CoachInvite | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<CoachFailure | null>(null);

  useEffect(() => {
    let alive = true;
    void client.getProfile().then((profile) => {
      if (!alive) return;
      setKnownName(profile.ok ? (profile.value.displayName ?? null) : '');
    });
    return () => {
      alive = false;
    };
  }, [client]);

  const askName = knownName === null;
  const missingName = askName && myName.trim().length === 0;

  async function generate() {
    if (busy || knownName === undefined || missingName) return;
    setBusy(true);
    setProblem(null);
    try {
      if (askName) {
        const saved = await client.setProfile(myName.trim());
        if (!saved.ok) {
          setProblem(saved.reason);
          return;
        }
        setKnownName(myName.trim());
      }
      const trimmed = label.trim();
      const created = await client.createInvite(trimmed.length > 0 ? trimmed : undefined);
      if (!created.ok) {
        setProblem(created.reason);
        return;
      }
      cache.invalidate('invites');
      setInvite(created.value);
    } finally {
      setBusy(false);
    }
  }

  return {
    label,
    setLabel,
    myName,
    setMyName,
    askName,
    missingName,
    ready: knownName !== undefined,
    invite,
    busy,
    problem,
    generate,
  };
}
