import * as SecureStore from 'expo-secure-store';

/**
 * Small key-value store for the account: the Keychain / Keystore through expo-secure-store. The web
 * has no secure store: there it falls back to sessionStorage (per tab), and to memory if that is not
 * there either (tests, private windows). Never used for anything but the session and the device id.
 */
const memory = new Map<string, string>();

/**
 * On the web the session lives per tab (sessionStorage), like the device id: each tab is its own device,
 * so logging in in another tab never swaps this tab's tokens, and two tabs never rotate the same refresh
 * token (a refresh token used twice revokes the whole family). Reloading the tab keeps the session.
 */
function webStorage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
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
