import { useCallback, useSyncExternalStore } from 'react';
import type { Repositories, Settings } from '@gym/core';

import { useRepositories } from './DataProvider';

export type HintKey = keyof Settings['hintsSeen'];

type Seen = Partial<Record<HintKey, boolean>>;

interface HintStore {
  seen: Seen;
  loaded: boolean;
  listeners: Set<() => void>;
  /** Immutable view for useSyncExternalStore. */
  snapshot: { seen: Seen; loaded: boolean };
}

/** One store per repositories instance, so every component sees a dismissal at once. */
const stores = new WeakMap<Repositories, HintStore>();

function emit(store: HintStore) {
  store.snapshot = { seen: store.seen, loaded: store.loaded };
  store.listeners.forEach((l) => l());
}

function storeFor(repos: Repositories): HintStore {
  const existing = stores.get(repos);
  if (existing) return existing;
  const store: HintStore = {
    seen: {},
    loaded: false,
    listeners: new Set(),
    snapshot: { seen: {}, loaded: false },
  };
  stores.set(repos, store);
  void repos.settings.get().then(
    (s) => {
      store.seen = { ...s.hintsSeen, ...store.seen };
      store.loaded = true;
      emit(store);
    },
    () => {
      // Unreadable settings: the hints stay hidden rather than nag.
      store.seen = { swipeSet: true, swipeWorkout: true, swipeTease: true };
      store.loaded = true;
      emit(store);
    },
  );
  return store;
}

function markSeen(store: HintStore, repos: Repositories, key: HintKey) {
  if (store.seen[key]) return;
  store.seen = { ...store.seen, [key]: true };
  emit(store);
  void repos.settings.update({ hintsSeen: { [key]: true } });
}

/**
 * A one-time hint flag (`Settings.hintsSeen`): `visible` only after the flags are read and while
 * the hint is unseen; `dismiss` hides it for good (persisted at once).
 */
export function useHint(key: HintKey): { visible: boolean; dismiss: () => void } {
  const repos = useRepositories();
  const store = storeFor(repos);
  const subscribe = useCallback(
    (listener: () => void) => {
      store.listeners.add(listener);
      return () => {
        store.listeners.delete(listener);
      };
    },
    [store],
  );
  const snap = useSyncExternalStore(
    subscribe,
    () => store.snapshot,
    () => store.snapshot,
  );
  const dismiss = useCallback(() => markSeen(store, repos, key), [store, repos, key]);
  return { visible: snap.loaded && !snap.seen[key], dismiss };
}
