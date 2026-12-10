/**
 * Base URL of the Kalk API. `EXPO_PUBLIC_API_URL` (inlined by Expo at build time); without it, the
 * local `wrangler dev` of `apps/api`. A trailing slash is dropped.
 */
export const DEFAULT_API_URL = 'http://localhost:8787';

export function resolveApiUrl(value: string | undefined = process.env.EXPO_PUBLIC_API_URL): string {
  const trimmed = value?.trim();
  return (trimmed ? trimmed : DEFAULT_API_URL).replace(/\/+$/, '');
}

export const API_URL = resolveApiUrl();

/**
 * Whether accounts exist in this build: an API URL was configured, or it is a development build
 * (where `localhost` is the local `wrangler dev`). A published update without `EXPO_PUBLIC_API_URL`
 * would point at `localhost`, which on a phone is nothing: there are no accounts yet, so no account
 * gate, no margin line in Hoy, no box in the Resumen (docs/DECISIONS.md).
 */
export function accountsAvailable(
  value: string | undefined = process.env.EXPO_PUBLIC_API_URL,
  dev: boolean = __DEV__,
): boolean {
  return Boolean(value?.trim()) || dev;
}

export const ACCOUNTS_AVAILABLE = accountsAvailable();
