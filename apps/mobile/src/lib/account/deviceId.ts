import { randomUUID } from 'expo-crypto';
import { Platform } from 'react-native';

import { kv } from './kv';

const DEVICE_KEY = 'kalk.deviceId';
let pending: Promise<string> | null = null;

/** On the web every browser tab is its own device for the sync (docs/V3-PLAN.md §9): sessionStorage, not localStorage. */
function tabStorage(): Storage | null {
  try {
    return Platform.OS === 'web' && typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  } catch {
    return null;
  }
}

/**
 * This device's id for the API: made once and kept (secure store on the phone; per tab on the web), the
 * same until the app is deleted or the tab is closed.
 */
export function getDeviceId(): Promise<string> {
  pending ??= (async () => {
    const tab = tabStorage();
    const saved = tab ? tab.getItem(DEVICE_KEY) : await kv.get(DEVICE_KEY);
    if (saved) return saved;
    const created = randomUUID();
    if (tab) tab.setItem(DEVICE_KEY, created);
    else await kv.set(DEVICE_KEY, created);
    return created;
  })().catch((error: unknown) => {
    pending = null;
    throw error;
  });
  return pending;
}
