import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  Keyboard,
  Platform,
  StyleSheet,
  View,
  type KeyboardEvent,
  type ViewInstance,
} from 'react-native';

import { DEV_KEYBOARD_HEIGHT } from '../lib/devKeyboard';
import { timeBar } from '../lib/timeBar';
import { colors, hit, radii, space, stroke } from '../theme';

import { PressableScale } from './PressableScale';
import { Text } from './Text';

interface KeyboardFrame {
  screenY: number;
  height: number;
}

/**
 * Bar on top of the iOS number pad while a TimeInput has focus: "Listo" and "Siguiente". Same
 * pattern as `RepsKeyboardBar` (it replaces the deprecated `InputAccessoryView`): render it as the
 * last child of a screen root with `flex: 1`. Android and web render nothing.
 */
export function TimeKeyboardBar() {
  const enabled = Platform.OS === 'ios' || DEV_KEYBOARD_HEIGHT !== null;
  const actions = useSyncExternalStore(timeBar.subscribe, timeBar.get);
  const [keyboard, setKeyboard] = useState<KeyboardFrame | null>(
    DEV_KEYBOARD_HEIGHT === null ? null : { screenY: 0, height: DEV_KEYBOARD_HEIGHT },
  );
  const [anchorY, setAnchorY] = useState<number | null>(null);
  const anchorRef = useRef<ViewInstance>(null);

  useEffect(() => {
    if (!enabled || DEV_KEYBOARD_HEIGHT !== null) return;
    const onFrame = (e: KeyboardEvent) => {
      anchorRef.current?.measureInWindow((_x, y) => setAnchorY(y > 0 ? y : null));
      setKeyboard({ screenY: e.endCoordinates.screenY, height: e.endCoordinates.height });
    };
    const subs = [
      Keyboard.addListener('keyboardWillShow', onFrame),
      Keyboard.addListener('keyboardWillChangeFrame', onFrame),
      Keyboard.addListener('keyboardWillHide', () => setKeyboard(null)),
    ];
    return () => subs.forEach((s) => s.remove());
  }, [enabled]);

  const lift =
    keyboard === null
      ? 0
      : DEV_KEYBOARD_HEIGHT !== null || anchorY === null
        ? keyboard.height
        : Math.max(0, anchorY - keyboard.screenY);

  return (
    <>
      <View ref={anchorRef} collapsable={false} pointerEvents="none" style={styles.anchor} />
      {enabled && actions !== null && keyboard !== null && keyboard.height > 0 ? (
        <View style={[styles.bar, { bottom: lift }]} accessibilityLabel="Atajos del teclado">
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Listo"
            onPress={() => actions.done()}
            style={styles.btn}
          >
            <Text variant="buttonS">Listo</Text>
          </PressableScale>
          <View style={styles.spacer} />
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Siguiente"
            onPress={() => actions.next()}
            style={[styles.btn, styles.btnAccent]}
          >
            <Text variant="buttonS" color="onAccent">
              Siguiente
            </Text>
          </PressableScale>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  anchor: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 0 },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    minHeight: hit.min + space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.xs + 2,
    backgroundColor: colors.surfaceRaised,
    borderTopWidth: stroke.hairline,
    borderTopColor: colors.border,
  },
  spacer: { flex: 1 },
  btn: {
    minHeight: hit.min,
    minWidth: hit.min + space.lg,
    paddingHorizontal: space.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    backgroundColor: colors.border,
  },
  btnAccent: { backgroundColor: colors.accent },
});
