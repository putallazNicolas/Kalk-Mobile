import { useEffect, useState } from 'react';

import { createExpoNetwork } from './network';
import { PREVIEW_SYNC } from '../account/previewParams';

const network = createExpoNetwork();

/**
 * Whether the phone has signal, live (expo-network). Starts as online: a wrong guess lasts a blink,
 * and nothing here blocks anything. The web preview can force it with `?offline=1`.
 */
export function useIsOnline(): boolean {
  const forced = PREVIEW_SYNC?.status === 'sinSeñal' ? false : undefined;
  const [online, setOnline] = useState(true);
  useEffect(() => {
    let alive = true;
    void Promise.resolve(network.isOnline()).then((value) => {
      if (alive) setOnline(value);
    });
    const unsubscribe = network.subscribe((value) => setOnline(value));
    return () => {
      alive = false;
      unsubscribe();
    };
  }, []);
  return forced ?? online;
}
