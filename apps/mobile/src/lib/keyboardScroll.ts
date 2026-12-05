import { Platform, TextInput } from 'react-native';

import { hit, space } from '../theme';

/** Height of our bar on top of the number pad ("Listo / Siguiente", "AMRAP / – / Siguiente"). */
export const KEYBOARD_BAR_HEIGHT = hit.min + space.sm;
/** Gap kept between the focused field and the top of our bar. */
export const FIELD_GAP = space.md;

/**
 * Bottom space of the Entrenando list while the keyboard is open: the keyboard, our bar and, when
 * visible, the rest timer bar (`restClearance`), so the last row can always scroll above the bar.
 * Without keyboard it is `base`, or `restClearance` when the rest bar is up.
 */
export function listBottomPadding({
  keyboardHeight,
  base,
  restClearance,
}: {
  keyboardHeight: number;
  base: number;
  restClearance: number;
}): number {
  if (keyboardHeight <= 0) return Math.max(base, restClearance);
  return keyboardHeight + KEYBOARD_BAR_HEIGHT + restClearance;
}

/**
 * Where to scroll so the focused field sits between the top of the list and our keyboard bar. All Y
 * values are in window coordinates; `scrollY` is the list's current offset. Returns `null` when the
 * field is already visible.
 */
export function fieldScrollTarget({
  fieldTop,
  fieldBottom,
  viewTop,
  windowHeight,
  keyboardHeight,
  scrollY,
}: {
  fieldTop: number;
  fieldBottom: number;
  viewTop: number;
  windowHeight: number;
  keyboardHeight: number;
  scrollY: number;
}): number | null {
  const barTop = windowHeight - keyboardHeight - KEYBOARD_BAR_HEIGHT;
  const below = fieldBottom + FIELD_GAP - barTop;
  if (below > 0) return Math.max(0, scrollY + below);
  const above = viewTop + FIELD_GAP - fieldTop;
  if (above > 0) return Math.max(0, scrollY - above);
  return null;
}

interface Measurable {
  measureInWindow: (cb: (x: number, y: number, width: number, height: number) => void) => void;
}

/** Window rectangle of the focused text field and the top of the scroll view, or nothing. */
export function measureFocusedField(
  view: Measurable | null,
  cb: (m: { fieldTop: number; fieldBottom: number; viewTop: number }) => void,
): void {
  if (view === null) return;
  view.measureInWindow((_x, viewTop) => {
    if (Platform.OS === 'web') {
      const el = typeof document === 'undefined' ? null : document.activeElement;
      if (el === null || el === document.body) return;
      const r = el.getBoundingClientRect();
      cb({ fieldTop: r.top, fieldBottom: r.bottom, viewTop });
      return;
    }
    const input = TextInput.State.currentlyFocusedInput();
    if (!input) return;
    input.measureInWindow((_fx, fieldTop, _w, h) =>
      cb({ fieldTop, fieldBottom: fieldTop + h, viewTop }),
    );
  });
}
