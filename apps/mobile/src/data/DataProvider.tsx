import { createDomainServices, type DomainServices, type Repositories } from '@gym/core';
import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react';

import { adjustStore } from '../lib/coach/adjustStore';

interface DataContextValue {
  repositories: Repositories;
  services: DomainServices;
}

const DataContext = createContext<DataContextValue | null>(null);

export function DataProvider({
  repositories,
  children,
}: {
  repositories: Repositories;
  children: ReactNode;
}) {
  const value = useMemo(
    () => ({ repositories, services: createDomainServices(repositories) }),
    [repositories],
  );
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('Data hooks must be used inside <DataProvider>');
  return ctx;
}

/**
 * The data every screen reads and writes. While the coach adjusts a program for one student
 * (`lib/coach/adjustStore`) it is that student's private in-memory copy, so the Armar día editor
 * works on it without touching the coach's own routines.
 */
export function useRepositories(): Repositories {
  const real = useData().repositories;
  const override = useSyncExternalStore(
    adjustStore.subscribe,
    adjustStore.getOverride,
    adjustStore.getOverride,
  );
  return override ?? real;
}

/** The real data, even while a student's copy is in use (the assign flow reads the coach's program). */
export function useRealRepositories(): Repositories {
  return useData().repositories;
}

export function useServices(): DomainServices {
  return useData().services;
}
