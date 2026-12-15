import type { ReactNode } from 'react';
import { useWindowDimensions } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { PREVIEW_ANDROID } from '../lib/account/previewParams';
import { PANEL_MIN_WIDTH } from '../lib/panel/mode';

/**
 * The web preview has no notch, status bar or home indicator, so safe-area bugs never showed up
 * there (CLAUDE.md, "Verificación contra el diseño"). On web every screen gets the insets of a
 * current iPhone (Dynamic Island 59, home indicator 34): headers, sheets and bottom bars lay out as
 * on the device. Web only; the iOS app uses the real insets.
 */
export const IPHONE_PREVIEW_INSETS = { top: 59, right: 0, bottom: 34, left: 0 } as const;

/** `?android=1` (design/S11 Android variants): status bar 40, gesture bar 24. */
export const ANDROID_PREVIEW_INSETS = { top: 40, right: 0, bottom: 24, left: 0 } as const;

/** A desktop browser (the panel, 1024 or more) has no notch: no insets. */
export const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 } as const;

export function PreviewInsets({ children }: { children: ReactNode }) {
  const { width } = useWindowDimensions();
  const insets =
    width >= PANEL_MIN_WIDTH
      ? NO_INSETS
      : PREVIEW_ANDROID
        ? ANDROID_PREVIEW_INSETS
        : IPHONE_PREVIEW_INSETS;
  return <SafeAreaInsetsContext.Provider value={insets}>{children}</SafeAreaInsetsContext.Provider>;
}
