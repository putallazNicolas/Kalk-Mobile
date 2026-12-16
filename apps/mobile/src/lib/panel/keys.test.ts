import { describe, expect, it } from '@jest/globals';

import { keyAction } from './keys';

describe('keyAction', () => {
  it('Tab and Enter move around, with Shift going back', () => {
    expect(keyAction({ key: 'Tab' }, true)).toBe('next');
    expect(keyAction({ key: 'Tab', shiftKey: true }, true)).toBe('prev');
    expect(keyAction({ key: 'Enter' }, true)).toBe('down');
    expect(keyAction({ key: 'Enter', shiftKey: true }, true)).toBe('up');
    expect(keyAction({ key: 'Escape' }, true)).toBe('cancel');
  });

  it('Ctrl and Cmd shortcuts work in and out of a field', () => {
    for (const typing of [true, false]) {
      expect(keyAction({ key: 'c', ctrlKey: true }, typing)).toBe('copy');
      expect(keyAction({ key: 'V', metaKey: true }, typing)).toBe('paste');
      expect(keyAction({ key: 'd', metaKey: true }, typing)).toBe('duplicate');
      expect(keyAction({ key: 'z', ctrlKey: true }, typing)).toBe('undo');
    }
    expect(keyAction({ key: 'z', ctrlKey: true, shiftKey: true }, false)).toBeNull();
    expect(keyAction({ key: 'x', ctrlKey: true }, false)).toBeNull();
  });

  it('bare letters are text inside a field and shortcuts outside it', () => {
    expect(keyAction({ key: 'n' }, true)).toBeNull();
    expect(keyAction({ key: 'Backspace' }, true)).toBeNull();
    expect(keyAction({ key: 'n' }, false)).toBe('newExercise');
    expect(keyAction({ key: 'Backspace' }, false)).toBe('delete');
    expect(keyAction({ key: 'F2' }, true)).toBe('rename');
    expect(keyAction({ key: 'a' }, false)).toBeNull();
    expect(keyAction({ key: 'Tab', altKey: true }, false)).toBeNull();
  });
});
