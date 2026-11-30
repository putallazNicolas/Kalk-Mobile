import { useEffect, useState } from 'react';
import { Keyboard, Platform, type KeyboardEvent, type ViewInstance } from 'react-native';

/**
 * Bottom padding a sheet needs: with the keyboard up, how far the sheet's bottom edge (window Y)
 * extends below the keyboard's top; otherwise the home indicator inset. `KeyboardAvoidingView`
 * measures the sheet relative to its parent, not the window, so inside a page sheet (which starts
 * lower than the screen) it comes up short, and it overrides any `paddingBottom` of its own.
 */
export function sheetBottomPadding({
  keyboardScreenY,
  sheetBottomY,
  insetBottom,
}: {
  keyboardScreenY: number | null;
  sheetBottomY: number;
  insetBottom: number;
}): number {
  if (keyboardScreenY === null) return insetBottom;
  return Math.max(0, sheetBottomY - keyboardScreenY);
}

/** Pass `attach` as the `ref` of the sheet's root `View` (`flex: 1`) and use `padding` as its `paddingBottom`. */
export function useSheetKeyboardPadding(insetBottom: number) {
  const [node, setNode] = useState<ViewInstance | null>(null);
  const [keyboardY, setKeyboardY] = useState<number | null>(null);
  const [sheetBottom, setSheetBottom] = useState(0);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const show = (e: KeyboardEvent) => {
      node?.measureInWindow((_x, y, _w, h) => {
        setSheetBottom(y + h);
        setKeyboardY(e.endCoordinates.height > 0 ? e.endCoordinates.screenY : null);
      });
    };
    const subs = [
      Keyboard.addListener('keyboardWillShow', show),
      Keyboard.addListener('keyboardWillChangeFrame', show),
      Keyboard.addListener('keyboardWillHide', () => setKeyboardY(null)),
    ];
    return () => subs.forEach((s) => s.remove());
  }, [node]);

  return {
    attach: setNode,
    padding: sheetBottomPadding({
      keyboardScreenY: keyboardY,
      sheetBottomY: sheetBottom,
      insetBottom,
    }),
  };
}
