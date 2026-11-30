import { describe, expect, it } from '@jest/globals';

import { toastTop } from '../components/Toast';

import { sheetBottomPadding } from './sheetKeyboard';

describe('sheetBottomPadding', () => {
  it('uses the home indicator inset without a keyboard', () => {
    expect(sheetBottomPadding({ keyboardScreenY: null, sheetBottomY: 844, insetBottom: 34 })).toBe(
      34,
    );
  });

  it('covers the overlap between the sheet bottom and the keyboard top (window coordinates)', () => {
    expect(sheetBottomPadding({ keyboardScreenY: 550, sheetBottomY: 844, insetBottom: 34 })).toBe(
      294,
    );
  });

  it('never goes negative when the keyboard is below the sheet', () => {
    expect(sheetBottomPadding({ keyboardScreenY: 900, sheetBottomY: 844, insetBottom: 34 })).toBe(
      0,
    );
  });
});

describe('toastTop', () => {
  it('sits 64 pt under the safe area, below any header row', () => {
    expect(toastTop(59)).toBe(123);
    expect(toastTop(0)).toBe(64);
  });
});
