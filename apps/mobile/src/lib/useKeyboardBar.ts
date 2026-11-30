import { useEffect, useRef, useState } from 'react';
import { Keyboard } from 'react-native';

import { timeBar, type TimeBarActions } from './timeBar';

/**
 * Wires a number-pad field (KG, REPS) to the screen's `TimeKeyboardBar`: "Siguiente" runs `next`
 * (the next field of the focus order; with none it just closes the keyboard) and "Listo" closes it.
 */
export function useKeyboardBar(next?: () => void) {
  const latest = useRef(next);
  useEffect(() => {
    latest.current = next;
  });
  const [actions] = useState<TimeBarActions>(() => ({
    next: () => (latest.current ?? Keyboard.dismiss)(),
    done: () => Keyboard.dismiss(),
  }));
  useEffect(() => () => timeBar.clear(actions), [actions]);
  return {
    actions,
    onFocus: () => timeBar.set(actions),
    onBlur: () => timeBar.clear(actions),
  };
}
