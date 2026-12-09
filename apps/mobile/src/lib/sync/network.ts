import type { SyncNetwork } from '@gym/core';
import { addNetworkStateListener, getNetworkStateAsync, type NetworkState } from 'expo-network';

/** Online when the OS says there is a connection that reaches the internet (unknown counts as online). */
export function isOnline(state: NetworkState): boolean {
  return state.isConnected !== false && state.isInternetReachable !== false;
}

/** The engine's network port on expo-network (included in Expo Go). */
export function createExpoNetwork(): SyncNetwork {
  return {
    async isOnline() {
      try {
        return isOnline(await getNetworkStateAsync());
      } catch {
        // No way to know: try, the engine backs off if the request fails.
        return true;
      }
    },
    subscribe(listener) {
      const subscription = addNetworkStateListener((state) => listener(isOnline(state)));
      return () => subscription?.remove?.();
    },
  };
}
