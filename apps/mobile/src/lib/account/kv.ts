import * as SecureStore from 'expo-secure-store';

/**
 * Small key-value store for the account: the Keychain / Keystore through expo-secure-store. The web
 * preview has no secure store: there it falls back to localStorage, and to memory if that is not
 * there either (tests, private windows). Never used for anything but the session and the device id.
 */
const memory = new Map<string, string>();

function webStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export const kv = {
  async get(key: string): Promise<string | null> {
    if (await SecureStore.isAvailableAsync()) return SecureStore.getItemAsync(key);
    return webStorage()?.getItem(key) ?? memory.get(key) ?? null;
  },
  async set(key: string, value: string): Promise<void> {
    if (await SecureStore.isAvailableAsync()) return SecureStore.setItemAsync(key, value);
    memory.set(key, value);
    webStorage()?.setItem(key, value);
  },
  async remove(key: string): Promise<void> {
    if (await SecureStore.isAvailableAsync()) return SecureStore.deleteItemAsync(key);
    memory.delete(key);
    webStorage()?.removeItem(key);
  },
};
