import { useEffect } from 'react';

const listeners = new Set<() => void>();

/** The students or invites changed (an invite made, renewed or cancelled): the sidebar counters reload. */
export function notifyCountersChanged(): void {
  for (const listener of [...listeners]) listener();
}

export function useOnCountersChanged(onChange: () => void): void {
  useEffect(() => {
    listeners.add(onChange);
    return () => void listeners.delete(onChange);
  }, [onChange]);
}
