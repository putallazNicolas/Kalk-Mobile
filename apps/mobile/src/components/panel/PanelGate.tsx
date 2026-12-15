import type { ReactNode } from 'react';

import { usePanelMode } from '../../lib/panel/mode';

import { PanelPhoneNotice } from './PanelPhoneNotice';

/**
 * The one place that decides between the phone app and the coach panel (design/S13 §2): `panel` is the
 * web at 1024 or more, `placeholder` the panel build on a narrow browser, `phone` everything else (native
 * never leaves it). `panel` and `phone` are elements: only the chosen one is mounted.
 */
export function PanelGate({ panel, phone }: { panel: ReactNode; phone: ReactNode }) {
  const mode = usePanelMode();
  if (mode === 'panel') return panel;
  if (mode === 'placeholder') return <PanelPhoneNotice />;
  return phone;
}
