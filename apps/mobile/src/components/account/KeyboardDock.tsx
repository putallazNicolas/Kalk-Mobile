import type { ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DEV_KEYBOARD_HEIGHT } from '../../lib/devKeyboard';
import { useKeyboardHeight } from '../../lib/useKeyboardHeight';
import { space } from '../../theme';

/** Clear space between the dock and the keyboard (design/S11 KeyboardDock). */
export const DOCK_GAP = space.md;
/** Closed keyboard: at least this much from the bottom edge (design/A1: 46 on an iPhone). */
const MIN_BOTTOM = 46;

interface KeyboardDockProps {
  children: ReactNode;
  /** Horizontal padding: 24 on the welcome screen, 16 on the email and code screens. */
  gutter?: number;
  /** Space between its children: 10, or 12 on the welcome screen. */
  gap?: number;
}

/**
 * The bottom block of an account screen (button, notices): it sits 12 pt above the keyboard and
 * never behind it (design/S11). Same strategy as Entrenando and NoteComposer: it lifts by
 * `useKeyboardHeight` on iOS and in the web preview (`?kb=`); on Android the window resizes
 * (`softwareKeyboardLayoutMode: "resize"` in app.json), so only the gap is left. Without a
 * keyboard it clears the home indicator.
 */
export function KeyboardDock({
  children,
  gutter = space.lg,
  gap = space.sm + 2,
}: KeyboardDockProps) {
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const lifted = Platform.OS === 'ios' || DEV_KEYBOARD_HEIGHT !== null;
  const bottom =
    keyboard > 0
      ? (lifted ? keyboard : 0) + DOCK_GAP
      : Math.max(insets.bottom + DOCK_GAP, MIN_BOTTOM);
  return (
    <View style={[styles.root, { gap, paddingHorizontal: gutter, paddingBottom: bottom }]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {},
});
