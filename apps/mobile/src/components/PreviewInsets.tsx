import type { ReactNode } from 'react';

/** On iOS the real safe-area insets apply: nothing to simulate (see PreviewInsets.web.tsx). */
export function PreviewInsets({ children }: { children: ReactNode }) {
  return children;
}
