import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

/** «/» outside a field calls `onSlash` (the search box of the lists). Web only. */
export function useSlashFocus(onSlash: () => void): void {
  const handler = useRef(onSlash);
  useEffect(() => {
    handler.current = onSlash;
  });
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const listener = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (e.key !== '/' || e.ctrlKey || e.metaKey || tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
      handler.current();
    };
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, []);
}
