/**
 * Web preview only: `?workouts=142` makes the welcome screen show the "quien actualiza desde la
 * V1.1" variant (design/A1) with that many workouts, to compare it against its artboard without
 * a database full of workouts. Same idea as `?kb=` (lib/devKeyboard.web.ts). Not shipped in native.
 */
function read(): number | null {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('workouts');
  const n = raw === null ? NaN : Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : null;
}
export const PREVIEW_WORKOUT_COUNT: number | null = read();

/**
 * Web preview only: `?android=1` draws the Android variants of the account screens (back arrow,
 * "Pegar", paddings) and an Android status bar and gesture bar (see `PreviewInsets.web.tsx`),
 * because the browser has no Android to run.
 */
export const PREVIEW_ANDROID: boolean =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('android') === '1';
