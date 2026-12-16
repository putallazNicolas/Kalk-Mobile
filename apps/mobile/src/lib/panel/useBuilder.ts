import {
  NotFoundError,
  ValidationError,
  type Exercise,
  type ID,
  type RoutineDetail,
} from '@gym/core';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useRepositories } from '../../data/DataProvider';
import { useAsync } from '../../data/useAsync';

import { createRoutineBuilder, type ActionResult } from './builder';
import type { Cell } from './cells';
import type { Clip } from './clipboard';

export interface BuilderToast {
  id: number;
  text: string;
  /** Has «Deshacer». */
  undo: boolean;
}

/** How long a pasted or added exercise stays lit (design/W4: «se ilumina en naranja unos segundos»). */
export const HIGHLIGHT_MS = 3000;
export const TOAST_MS = 6000;

/**
 * State of the builder screen over one routine (design/W4): the routine from the repos, the
 * clipboard, the toast with «Deshacer» and the lit exercises. Every action goes through
 * `createRoutineBuilder`, so it is persisted at once, and then reloads the routine.
 */
export function useBuilder(routineId: ID) {
  const repos = useRepositories();
  const [version, setVersion] = useState(0);
  const builder = useMemo(() => createRoutineBuilder(repos), [repos]);
  // Another routine: the undo history of the previous one does not apply.
  useEffect(() => {
    builder.clearHistory();
  }, [builder, routineId]);
  const load = useAsync<RoutineDetail | null>(
    () => repos.routines.getById(routineId),
    [repos, routineId, version],
  );
  const exercisesLoad = useAsync<Exercise[]>(
    () => repos.exercises.list({ includeArchived: true }),
    [repos, version],
  );
  const [clip, setClip] = useState<Clip | null>(null);
  const [copiedDayId, setCopiedDayId] = useState<ID | null>(null);
  const [toast, setToast] = useState<BuilderToast | null>(null);
  const [lit, setLit] = useState<ReadonlySet<ID>>(new Set());
  const nextToast = useRef(0);
  // Edits run one after the other: Tab saves a cell behind the cursor and the next one must see it.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const enqueue = useCallback(<T>(job: () => Promise<T>): Promise<T> => {
    const next = queue.current.then(job, job);
    queue.current = next.catch(() => undefined);
    return next;
  }, []);

  const exercises = useMemo(
    () => new Map((exercisesLoad.data ?? []).map((e) => [e.id, e] as const)),
    [exercisesLoad.data],
  );

  const say = useCallback((text: string, undo: boolean) => {
    nextToast.current += 1;
    setToast({ id: nextToast.current, text, undo });
  }, []);

  // The toast goes away by itself.
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast((cur) => (cur?.id === toast.id ? null : cur)), TOAST_MS);
    return () => clearTimeout(t);
  }, [toast]);
  // What was just pasted or added is lit for a few seconds.
  const [litAt, setLitAt] = useState(0);
  useEffect(() => {
    if (lit.size === 0) return;
    const t = setTimeout(() => setLit(new Set()), HIGHLIGHT_MS);
    return () => clearTimeout(t);
  }, [lit, litAt]);

  /** Runs an action; its toast (with «Deshacer») shows, the routine reloads, a failure says so. */
  const run = useCallback(
    async <T extends ActionResult>(action: () => Promise<T>): Promise<T | null> => {
      try {
        const res = await enqueue(action);
        setVersion((v) => v + 1);
        say(res.toast, true);
        if (res.createdIds?.length) {
          setLit(new Set(res.createdIds));
          setLitAt((n) => n + 1);
        }
        return res;
      } catch (e) {
        say(
          e instanceof ValidationError || e instanceof NotFoundError
            ? 'No se pudo hacer ese cambio.'
            : 'No pudimos guardar el cambio. Probá de nuevo.',
          false,
        );
        setVersion((v) => v + 1);
        return null;
      }
    },
    [say, enqueue],
  );

  const editCell = useCallback(
    async (cell: Cell, text: string): Promise<string | null> => {
      try {
        const res = await enqueue(() => builder.editCell(cell, text));
        setVersion((v) => v + 1);
        if (!res.ok) return res.error;
        return null;
      } catch {
        say('No pudimos guardar el cambio. Probá de nuevo.', false);
        return 'No pudimos guardar.';
      }
    },
    [builder, say, enqueue],
  );

  const copy = useCallback(
    async (dayId: ID, selection?: readonly ID[]) => {
      const { clip: next, toast: text } = await builder.copy(dayId, selection);
      setClip(next);
      setCopiedDayId(dayId);
      say(text, false);
    },
    [builder, say],
  );

  const undo = useCallback(async () => {
    try {
      const text = await enqueue(() => builder.undo());
      setVersion((v) => v + 1);
      say(text ?? 'No hay nada para deshacer.', false);
    } catch {
      setVersion((v) => v + 1);
      say('No pudimos deshacer.', false);
    }
  }, [builder, say, enqueue]);

  return {
    builder,
    routine: load.data ?? null,
    loading: load.loading || exercisesLoad.loading,
    failed: load.data === null && !load.loading,
    exercises,
    clip,
    copiedDayId,
    toast,
    dismissToast: () => setToast(null),
    lit,
    run,
    editCell,
    copy,
    undo,
    say,
    reload: () => setVersion((v) => v + 1),
  };
}
