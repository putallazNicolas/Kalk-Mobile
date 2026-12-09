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
