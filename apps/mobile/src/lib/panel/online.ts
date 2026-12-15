import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { useSyncSnapshot } from '../sync/SyncProvider';

function browserOnline(): boolean {
  const nav = (globalThis as { navigator?: { onLine?: boolean } }).navigator;
  return nav?.onLine !== false;
}

/** Why a write button is off without a connection (design/W5). */
export const OFFLINE_WRITE_TEXT =
  'Sin conexión: para guardar hace falta internet. Lo que escribiste queda.';

/**
 * Whether the panel has a connection: the browser says so (`online` / `offline` events) and the sync
 * engine does not report «sinSeñal». The panel is always online, so when this is false the page says so
 * and its writes (comments, invites, builder edits) are disabled; what was typed stays (drafts).
 */
export function useOnline(): boolean {
  const snapshot = useSyncSnapshot();
  const [browser, setBrowser] = useState(browserOnline);
  useEffect(() => {
    const target = Platform.OS === 'web' ? (globalThis as unknown as EventTarget) : undefined;
    if (!target?.addEventListener) return;
    const sync = () => setBrowser(browserOnline());
    target.addEventListener('online', sync);
    target.addEventListener('offline', sync);
    return () => {
      target.removeEventListener('online', sync);
      target.removeEventListener('offline', sync);
    };
  }, []);
  return browser && snapshot.status !== 'sinSeñal';
}
