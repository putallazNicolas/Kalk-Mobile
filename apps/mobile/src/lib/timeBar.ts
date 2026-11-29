/** What the keyboard bar of the focused TimeInput can do (design/S7 §2: "Siguiente" and "Listo"). */
export interface TimeBarActions {
  /** Saves the typed time and moves to the TIEMPO cell of the next pending set, if any. */
  next: () => void;
  /** Saves the typed time and closes the keyboard. */
  done: () => void;
}

let active: TimeBarActions | null = null;
const listeners = new Set<() => void>();

function set(next: TimeBarActions | null) {
  if (active === next) return;
  active = next;
  listeners.forEach((l) => l());
}

/** The one TimeInput that has focus, shared with the `TimeKeyboardBar` of the screen. */
export const timeBar = {
  set,
  /** Clears only if `mine` is still the active one (a blur after the next field took focus). */
  clear(mine: TimeBarActions) {
    if (active === mine) set(null);
  },
  get: () => active,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
