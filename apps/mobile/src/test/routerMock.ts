import { jest } from '@jest/globals';
import { useEffect, type ReactNode } from 'react';

/** Route params the mocked `useLocalSearchParams` returns. Set before rendering a route. */
export const routeParams: { current: Record<string, string> } = { current: {} };

/** The path the mocked `usePathname` returns (panel tests). */
export const pathname: { current: string } = { current: '/' };

export const router = {
  back: jest.fn(),
  push: jest.fn(),
  navigate: jest.fn(),
  replace: jest.fn(),
  dismissTo: jest.fn(),
  dismissAll: jest.fn(),
  setParams: jest.fn(),
  canGoBack: jest.fn(() => true),
  canDismiss: jest.fn(() => false),
};

/** Minimal expo-router for screen tests: params, a router spy and focus effects run on mount. */
/** The options the screen last passed to <Stack.Screen> (e.g. to check headerRight is not set). */
export const stackOptions: { current: { headerRight?: () => ReactNode } | undefined } = {
  current: undefined,
};

export const expoRouterMock = {
  useLocalSearchParams: () => routeParams.current,
  useRouter: () => router,
  usePathname: () => pathname.current,
  Redirect: () => null,
  // Renders only the right side of the native header, so tests can reach its buttons.
  Stack: {
    Screen: ({ options }: { options?: { headerRight?: () => ReactNode } }) => {
      stackOptions.current = options;
      return options?.headerRight?.() ?? null;
    },
  },
  // Callers pass a memoized callback (useCallback), so this runs once, like a first focus.
  useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
};
