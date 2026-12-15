import type { AuthLocale } from '@gym/core';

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

/**
 * The public site (privacy policy). `EXPO_PUBLIC_SITE_URL` when set; the default is the current
 * domain. Changing domains is changing this variable, not the code (docs/DECISIONS.md).
 */
export const DEFAULT_SITE_URL = 'https://kalk.com.ar';

export function resolveSiteUrl(
  value: string | undefined = process.env.EXPO_PUBLIC_SITE_URL,
): string {
  const trimmed = value?.trim();
  return (trimmed ? trimmed : DEFAULT_SITE_URL).replace(/\/+$/, '');
}

export const SITE_URL = resolveSiteUrl();

/**
 * The language of the login email: the phone's. English when the phone is in English, Spanish
 * otherwise (the app itself is only in Spanish).
 */
export function phoneLocale(
  tag: string | undefined = Intl.DateTimeFormat().resolvedOptions().locale,
): AuthLocale {
  return tag?.toLowerCase().startsWith('en') ? 'en' : 'es';
}

/**
 * The coach panel (design/S13): the web export of this app, served by `apps/panel` at its own origin.
 * `EXPO_PUBLIC_PANEL_URL` is set only when building that export; without it a web build is the dev
 * preview of the phone app. The domain comes from here and from the Worker's `APP_ORIGIN`, never from code.
 */
export function resolvePanelUrl(
  value: string | undefined = process.env.EXPO_PUBLIC_PANEL_URL,
): string | null {
  const trimmed = value?.trim().replace(/\/+$/, '');
  return trimmed ? trimmed : null;
}

export const PANEL_URL = resolvePanelUrl();
