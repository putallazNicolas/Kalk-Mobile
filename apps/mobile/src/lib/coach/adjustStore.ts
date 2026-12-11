import {
  createInMemoryRepositories,
  type DataSnapshot,
  type ProgramDoc,
  type Repositories,
} from '@gym/core';
import { useSyncExternalStore } from 'react';

/** Who is being adjusted and against which program (the coach's, untouched). */
export interface AdjustSession {
  userId: string;
  displayName: string;
  routineId: string;
  base: ProgramDoc;
}

/**
 * «Ajustar» per student (design/P6 board 4): the coach edits a private in-memory copy of the
 * routine, one per student, with the Armar día editor of always. Nothing touches the coach's local
 * database: while a student is being adjusted `useRepositories()` answers with that copy.
 */
const sandboxes = new Map<string, Repositories>();
let active: AdjustSession | null = null;
let version = 0;
const listeners = new Set<() => void>();

function emit(): void {
  version += 1;
  for (const listener of listeners) listener();
}

/** The routine alone (days, exercises, groups, weeks) plus the catalog, in a fresh memory database. */
async function createSandbox(real: Repositories, routineId: string): Promise<Repositories> {
  const snap: DataSnapshot = await real.backup.snapshot();
  const days = snap.routineDays.filter((d) => d.routineId === routineId);
  const dayIds = new Set(days.map((d) => d.id));
  const memory = createInMemoryRepositories({ seed: false });
  await memory.backup.restore({
    ...snap,
    routines: snap.routines.filter((r) => r.id === routineId),
    routineDays: days,
    plannedExercises: snap.plannedExercises.filter((p) => dayIds.has(p.dayId)),
    plannedGroups: snap.plannedGroups.filter((g) => dayIds.has(g.dayId)),
    routineWeeks: (snap.routineWeeks ?? []).filter((w) => w.routineId === routineId),
    workouts: [],
    workoutExercises: [],
    workoutSets: [],
    workoutGroups: [],
    workoutSetAccessories: [],
    workoutComments: [],
  });
  return memory;
}

export const adjustStore = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  getVersion: (): number => version,
  getActive: (): AdjustSession | null => active,
  /** The copy to use instead of the real repositories while a student is being adjusted. */
  getOverride: (): Repositories | null => (active ? (sandboxes.get(active.userId) ?? null) : null),
  /** The student's copy, when the coach already adjusted something for them. */
  sandboxOf: (userId: string): Repositories | undefined => sandboxes.get(userId),
  /** Opens (or reopens) the copy of `session.userId` and starts using it. */
  async begin(real: Repositories, session: AdjustSession): Promise<void> {
    if (!sandboxes.has(session.userId)) {
      sandboxes.set(session.userId, await createSandbox(real, session.routineId));
    }
    active = session;
    emit();
  },
  /** Back to the coach's own data; the copies are kept for the review. */
  end(): void {
    if (!active) return;
    active = null;
    emit();
  },
  /** «Volver al programa»: forgets one student's adjustments. */
  discard(userId: string): void {
    sandboxes.delete(userId);
    if (active?.userId === userId) active = null;
    emit();
  },
  /** Leaves the assign flow: forgets every copy. */
  clear(): void {
    if (sandboxes.size === 0 && active === null) return;
    sandboxes.clear();
    active = null;
    emit();
  },
};

/** The student being adjusted right now, or null. */
export function useAdjustSession(): AdjustSession | null {
  return useSyncExternalStore(adjustStore.subscribe, adjustStore.getActive, adjustStore.getActive);
}

/** Bumps whenever a copy is created, discarded or the adjusting ends (to refresh summaries). */
export function useAdjustVersion(): number {
  return useSyncExternalStore(
    adjustStore.subscribe,
    adjustStore.getVersion,
    adjustStore.getVersion,
  );
}
