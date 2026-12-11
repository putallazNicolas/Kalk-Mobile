/** Design tokens: colors (design/S3). Never hard-code colors outside src/theme. */
export const colors = {
  background: '#0B0B0C',
  /** Fully transparent background color, for vertical fades into the background. */
  backgroundClear: 'rgba(11,11,12,0)',
  surface: '#141416',
  surfaceRaised: '#1C1C1F',
  divider: '#1F1F22',
  border: '#2A2A2E',
  borderRaised: '#2F2F33',
  borderStrong: '#3A3A3F',
  textPrimary: '#F4F4F2',
  textBody: '#C9C9CC',
  textSecondary: '#9A9A9F',
  textTertiary: '#7C7C82',
  textDisabled: '#5E5E64',
  accent: '#FF5B1F',
  accentPressed: '#E04A12',
  accentMuted: 'rgba(255,91,31,0.12)',
  /** Active destination of the Android NavigationBar (design/S12): the accent at 22 %. */
  accentPill: 'rgba(255,91,31,0.22)',
  accentFaint: 'rgba(255,91,31,0.10)',
  /** Start of the 1.2 s highlight of a just-saved exercise row (fades to accentFaint). */
  accentHighlight: 'rgba(255,91,31,0.32)',
  accentBorder: 'rgba(255,91,31,0.45)',
  accentHalo: 'rgba(255,91,31,0.25)',
  onAccent: '#0B0B0C',
  success: '#3DDC84',
  successMuted: 'rgba(61,220,132,0.12)',
  successPressed: 'rgba(61,220,132,0.42)',
  successFaint: 'rgba(61,220,132,0.10)',
  /**
   * successMuted and successPressed composited over surface: opaque, for rows that can be swiped
   * (SwipeToDelete draws its red action behind them, and nothing may show through).
   */
  successRow: '#192C23',
  successRowPressed: '#256844',
  successBorder: 'rgba(61,220,132,0.30)',
  successBorderStrong: 'rgba(61,220,132,0.45)',
  record: '#FFC83D',
  recordMuted: 'rgba(255,200,61,0.16)',
  recordBorder: 'rgba(255,200,61,0.45)',
  /** Border of the no-signal notice of the account flow (design/A2, A3): #FFC83D at 33 %. */
  recordBorderFaint: 'rgba(255,200,61,0.33)',
  /** The "white lights" of the workout summary (design/P04). */
  light: '#FFFFFF',
  lightHalo: 'rgba(255,255,255,0.45)',
  danger: '#FF4D6A',
  dangerMuted: 'rgba(255,77,106,0.14)',
  /** Outline of the list of what "Borrar cuenta" deletes (design/A6). */
  dangerBorder: 'rgba(255,77,106,0.4)',
  chartWeight: '#8A8A90',
  /** Faint white fill of round buttons over the background (back button of the account flow). */
  fillFaint: 'rgba(255,255,255,0.08)',
  scrim: 'rgba(0,0,0,0.66)',
  /** Dims what is behind a non-blocking floating card (rest notification prompt, design/F1 4A). */
  scrimLight: 'rgba(0,0,0,0.35)',
  transparent: 'transparent',
} as const;

export type ColorToken = keyof typeof colors;
