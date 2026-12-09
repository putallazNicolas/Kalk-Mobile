import { createAuthClient, type AuthClient, type FetchLike } from '@gym/core';

import { API_URL } from './config';

/** React Native's global `fetch` already has the shape the clients take. */
export const transportFetch: FetchLike = (url, init) => fetch(url, init);

/** The login client of this app, pointed at `EXPO_PUBLIC_API_URL`. */
export const authClient: AuthClient = createAuthClient({ baseUrl: API_URL, fetch: transportFetch });
