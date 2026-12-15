import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

/**
 * Arrow keys on the web page (↑ ↓ change the workout without leaving the keyboard). Ignored while
 * typing in a field. Does nothing outside the browser.
 */
export function useArrowKeys(onKey: (key: 'up' | 'down') => void): void {
  const handler = useRef(onKey);
  useEffect(() => {
    handler.current = onKey;
  });
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const listener = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      handler.current(e.key === 'ArrowUp' ? 'up' : 'down');
    };
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, []);
}
