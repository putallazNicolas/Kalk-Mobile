import { describe, expect, it } from '@jest/globals';

import {
  GRID_GAP,
  GRID_PAD,
  MIN_COL,
  NAME_COL,
  SCROLL_COL,
  groupGridLayout,
  scrollOffsetForRound,
} from './groupGrid';

/** Width of the grid row on a 393 pt iPhone (screen - gutters - card padding), as measured. */
const PHONE = 343;

describe('groupGridLayout', () => {
  it('shares the width for 1 to 5 rounds', () => {
    for (let r = 1; r <= 5; r++) {
      const l = groupGridLayout(PHONE, r);
      expect(l.scrolls).toBe(false);
      expect(l.colWidth).toBeGreaterThanOrEqual(MIN_COL);
      expect(
        2 * GRID_PAD + NAME_COL + GRID_GAP + r * l.colWidth + (r - 1) * GRID_GAP,
      ).toBeLessThanOrEqual(PHONE);
    }
  });

  it('gives fewer rounds wider columns', () => {
    expect(groupGridLayout(PHONE, 2).colWidth).toBeGreaterThan(groupGridLayout(PHONE, 3).colWidth);
  });

  it('scrolls from 6 rounds with a column that does not shrink', () => {
    expect(groupGridLayout(PHONE, 6)).toEqual({ scrolls: true, colWidth: SCROLL_COL });
  });

  it('scrolls on a narrow screen when 5 rounds fall under the minimum', () => {
    expect(groupGridLayout(300, 5).scrolls).toBe(true);
    expect(groupGridLayout(300, 3).scrolls).toBe(false);
  });

  it('assumes it fits until measured', () => {
    expect(groupGridLayout(0, 8).scrolls).toBe(false);
  });
});

describe('scrollOffsetForRound', () => {
  const view = 230;
  it('stays at the start for the first rounds', () => {
    expect(scrollOffsetForRound(1, 8, SCROLL_COL, view)).toBe(0);
    expect(scrollOffsetForRound(2, 8, SCROLL_COL, view)).toBe(0);
  });

  it('centers a middle round', () => {
    const x = scrollOffsetForRound(5, 12, SCROLL_COL, view);
    const left = 4 * (SCROLL_COL + GRID_GAP) - x;
    expect(Math.abs(left - (view - SCROLL_COL) / 2)).toBeLessThanOrEqual(
      (SCROLL_COL + GRID_GAP) / 2,
    );
    expect(x % (SCROLL_COL + GRID_GAP)).toBe(0);
  });

  it('never scrolls past the end', () => {
    const content = 8 * (SCROLL_COL + GRID_GAP) - GRID_GAP;
    expect(scrollOffsetForRound(8, 8, SCROLL_COL, view)).toBe(content - view);
  });
});
