import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

import { DEV_KEYBOARD_HEIGHT } from './devKeyboard';

/**
 * Height of the on-screen keyboard (0 when closed). For bars fixed to the bottom of a screen whose
 * bottom edge is the screen's: they lift by this much so the keyboard never covers them.
 */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(DEV_KEYBOARD_HEIGHT ?? 0);
  useEffect(() => {
    if (DEV_KEYBOARD_HEIGHT !== null) return;
    const ios = Platform.OS === 'ios';
    const subs = [
      Keyboard.addListener(ios ? 'keyboardWillChangeFrame' : 'keyboardDidShow', (e) =>
        setHeight(e.endCoordinates.height),
      ),
      Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setHeight(0)),
    ];
    return () => subs.forEach((s) => s.remove());
  }, []);
  return height;
}
