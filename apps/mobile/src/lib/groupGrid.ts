/** Layout rules of the GroupTable grid (design/S8 §3): rounds share the width, or scroll. */

/** First column: the A1 badge plus the short name ("Dominadas" fits on one line). */
export const NAME_COL = 96;
export const GRID_GAP = 4;
/** Inset of the grid on each side, so it sits just inside the load panel below it. */
export const GRID_PAD = 2;
/** Narrowest round column that holds "80kg×8" with the unit small, without shrinking the number (S8 had 44 pt, no unit). */
export const MIN_COL = 60;
/** Up to this many rounds fit on the screen; more scroll sideways. */
export const MAX_FIT = 5;
/** Round column width when the grid scrolls: wide enough for "100kg×10" or "1:30" without shrinking. */
export const SCROLL_COL = 72;

export interface GridLayout {
  /** More rounds than fit at the minimum width: the columns scroll, the name column stays. */
  scrolls: boolean;
  /** Width of one round column when it scrolls; when it does not, columns are flex 1. */
  colWidth: number;
}

/** Width the round columns have, given the width of the whole grid row. */
export function roundsViewport(gridWidth: number): number {
  return gridWidth - 2 * GRID_PAD - NAME_COL - GRID_GAP;
}

/** Decides whether `rounds` columns share `gridWidth` (the full row) or scroll. */
export function groupGridLayout(gridWidth: number, rounds: number): GridLayout {
  // Not measured yet: assume it fits, the real width arrives with onLayout.
  if (gridWidth <= 0 || rounds <= 0) return { scrolls: false, colWidth: MIN_COL };
  const avail = roundsViewport(gridWidth);
  const fit = (avail - (rounds - 1) * GRID_GAP) / rounds;
  if (rounds <= MAX_FIT && fit >= MIN_COL) return { scrolls: false, colWidth: Math.floor(fit) };
  return { scrolls: true, colWidth: SCROLL_COL };
}

/** Offset, a whole number of columns so they line up with the name column, that puts `round` (1-based) near the middle. */
export function scrollOffsetForRound(
  round: number,
  rounds: number,
  colWidth: number,
  viewportWidth: number,
): number {
  const step = colWidth + GRID_GAP;
  const content = rounds * step - GRID_GAP;
  const max = Math.max(0, content - viewportWidth);
  const centered = (round - 1) * step - (viewportWidth - colWidth) / 2;
  const snapped = Math.round(centered / step) * step;
  return Math.min(max, Math.max(0, snapped));
}
