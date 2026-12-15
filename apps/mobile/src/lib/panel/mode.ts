import { Platform, useWindowDimensions } from 'react-native';

import { PANEL_URL } from '../account/config';

/** Below this width there is no panel (design/S13 §2). */
export const PANEL_MIN_WIDTH = 1024;
/** From this width the sidebar has labels (248); between the two it is icons only (72). */
export const PANEL_WIDE_WIDTH = 1280;

/**
 * - `panel`: web at 1024 or more: the coach panel (WebShell).
 * - `placeholder`: the panel build on a narrow browser: «Tu Kalk está en el teléfono» (S13 W5).
 * - `phone`: everything else. Native never leaves this one, and a plain web build (the dev preview,
 *   at phone width) keeps drawing the phone app.
 */
export type PanelMode = 'panel' | 'placeholder' | 'phone';

export function panelModeFor(o: { os: string; width: number; panelBuild: boolean }): PanelMode {
  if (o.os !== 'web') return 'phone';
  if (o.width >= PANEL_MIN_WIDTH) return 'panel';
  return o.panelBuild ? 'placeholder' : 'phone';
}

export function usePanelMode(): PanelMode {
  const { width } = useWindowDimensions();
  return panelModeFor({ os: Platform.OS, width, panelBuild: PANEL_URL !== null });
}

/** The sidebar is icons only (72) between 1024 and 1279. */
export const sidebarCompact = (width: number): boolean => width < PANEL_WIDE_WIDTH;
