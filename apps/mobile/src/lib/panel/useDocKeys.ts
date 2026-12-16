import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { keyAction, type KeyAction, type KeyInfo } from './keys';

/**
 * The builder's shortcuts for a key pressed outside any field (N new exercise, ⌫ delete, ⌘Z undo…).
 * Inside a cell the cell hands its key to the same `keyAction`. Web only; does nothing elsewhere.
 */
export function useDocKeys(
  onAction: (action: KeyAction, e: KeyInfo) => void,
  enabled = true,
): void {
  const handler = useRef(onAction);
  useEffect(() => {
    handler.current = onAction;
  });
  useEffect(() => {
    if (!enabled || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const listener = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      // Inside a field the field decides (its own onKeyPress); a button keeps Enter and Space.
      if (typing) return;
      if (tag === 'BUTTON' && (e.key === 'Enter' || e.key === ' ' || e.key === 'Tab')) return;
      if (e.key === 'Tab' || e.key === 'Enter') return;
      const action = keyAction(e, false);
      if (!action) return;
      e.preventDefault();
      handler.current(action, e);
    };
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, [enabled]);
}
