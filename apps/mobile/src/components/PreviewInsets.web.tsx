import type { ReactNode } from 'react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

/**
 * The web preview has no notch, status bar or home indicator, so safe-area bugs never showed up
 * there (CLAUDE.md, "Verificación contra el diseño"). On web every screen gets the insets of a
 * current iPhone (Dynamic Island 59, home indicator 34): headers, sheets and bottom bars lay out as
 * on the device. Web only; the iOS app uses the real insets.
 */
export const IPHONE_PREVIEW_INSETS = { top: 59, right: 0, bottom: 34, left: 0 } as const;

export function PreviewInsets({ children }: { children: ReactNode }) {
  return (
    <SafeAreaInsetsContext.Provider value={IPHONE_PREVIEW_INSETS}>
      {children}
    </SafeAreaInsetsContext.Provider>
  );
}
