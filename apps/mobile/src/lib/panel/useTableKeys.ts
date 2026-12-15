import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

export interface TableKeyHandlers {
  /** «/»: focus the search box. */
  onSearch: () => void;
  onArrow: (key: 'ArrowDown' | 'ArrowUp' | 'Home' | 'End') => void;
  onEnter: () => void;
  onEscape: () => void;
}

interface KeyEventLike {
  key: string;
  target?: { tagName?: string; isContentEditable?: boolean } | null;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  preventDefault?: () => void;
}

/** Whether a key press happened while typing in a field (shortcuts must not steal letters). */
export function isTyping(target: KeyEventLike['target']): boolean {
  const tag = target?.tagName?.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!target?.isContentEditable;
}

/**
 * Keyboard of the student table (web only): «/» searches, ↑ ↓ move, Enter opens, Esc clears.
 * Typing in a field only keeps Esc and ↓ (to jump from the search box into the rows).
 */
export function useTableKeys(handlers: TableKeyHandlers, enabled = true): void {
  const ref = useRef(handlers);
  useEffect(() => {
    ref.current = handlers;
  });
  useEffect(() => {
    const doc =
      Platform.OS === 'web' ? (globalThis as { document?: Document }).document : undefined;
    if (!enabled || !doc) return;
    const listener = (raw: Event) => {
      const e = raw as unknown as KeyEventLike;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const typing = isTyping(e.target);
      const h = ref.current;
      if (e.key === 'Escape') return h.onEscape();
      if (typing) {
        if (e.key === 'ArrowDown') {
          e.preventDefault?.();
          h.onArrow('ArrowDown');
        }
        if (e.key === 'Enter') h.onEnter();
        return;
      }
      if (e.key === '/') {
        e.preventDefault?.();
        h.onSearch();
      } else if (
        e.key === 'ArrowDown' ||
        e.key === 'ArrowUp' ||
        e.key === 'Home' ||
        e.key === 'End'
      ) {
        e.preventDefault?.();
        h.onArrow(e.key);
      } else if (e.key === 'Enter') h.onEnter();
    };
    doc.addEventListener('keydown', listener);
    return () => doc.removeEventListener('keydown', listener);
  }, [enabled]);
}
