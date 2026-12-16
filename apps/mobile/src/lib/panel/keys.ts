/** What a key press means in the builder grid (design/W4 shortcuts bar and S13 «Atajos»). */
export type KeyAction =
  | 'next'
  | 'prev'
  | 'down'
  | 'up'
  | 'cancel'
  | 'copy'
  | 'paste'
  | 'duplicate'
  | 'undo'
  | 'newExercise'
  | 'rename'
  | 'delete';

export interface KeyInfo {
  key?: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}

/**
 * Tab / Shift+Tab: next / previous cell. Enter / Shift+Enter: down / up. ⌘ or Ctrl + C, V, D, Z:
 * copy, paste, duplicate day, undo. While `typing` in a cell the bare letters are text, so N (new
 * exercise), F2 (rename) and ⌫ (delete) only work outside a field. null = not ours.
 */
export function keyAction(e: KeyInfo, typing: boolean): KeyAction | null {
  const mod = e.ctrlKey === true || e.metaKey === true;
  const key = e.key ?? '';
  if (e.altKey) return null;
  if (key === 'Tab') return e.shiftKey ? 'prev' : 'next';
  if (key === 'Enter' && !mod) return e.shiftKey ? 'up' : 'down';
  if (key === 'Escape') return 'cancel';
  if (mod) {
    switch (key.toLowerCase()) {
      case 'c':
        return 'copy';
      case 'v':
        return 'paste';
      case 'd':
        return 'duplicate';
      case 'z':
        return e.shiftKey ? null : 'undo';
      default:
        return null;
    }
  }
  if (key === 'F2') return 'rename';
  if (typing) return null;
  if (key.toLowerCase() === 'n') return 'newExercise';
  if (key === 'Backspace' || key === 'Delete') return 'delete';
  return null;
}
