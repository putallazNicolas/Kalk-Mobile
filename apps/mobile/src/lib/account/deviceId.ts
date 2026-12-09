import { randomUUID } from 'expo-crypto';

import { kv } from './kv';

const DEVICE_KEY = 'kalk.deviceId';
let pending: Promise<string> | null = null;

/** This phone's id for the API: made once, kept in the secure store, the same until the app is deleted. */
export function getDeviceId(): Promise<string> {
  pending ??= (async () => {
    const saved = await kv.get(DEVICE_KEY);
    if (saved) return saved;
    const created = randomUUID();
    await kv.set(DEVICE_KEY, created);
    return created;
  })().catch((error: unknown) => {
    pending = null;
    throw error;
  });
  return pending;
}
