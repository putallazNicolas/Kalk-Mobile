import type { Accessory, WorkoutDetail, WorkoutSet } from '@gym/core';
import { useEffect, useRef, useState } from 'react';

import { attempt } from '../lib/errors';

import { useRepositories, useServices } from './DataProvider';
import { useSettings } from './useSettings';

/** What the set rows need to draw accessories; undefined while the switch is off. */
export interface WorkoutAccessories {
  /** Chips of each exercise, by catalog exercise id (getExerciseAccessories). */
  chips: Readonly<Record<string, Accessory[]>>;
  /** Names of every accessory (deleted ones too: old sets keep showing them). */
  names: Readonly<Record<string, string>>;
  /** AC-1a: turns one accessory on or off in a set and the pending sets after it. */
  onToggle: (setId: string, accessoryId: string, on: boolean) => void;
  /** Reloads the chips of one exercise (after the ExerciseAccessorySheet). */
  reload: (exerciseId: string) => void;
}

interface Options {
  /** Latest workout (a ref: several taps can land before a render). */
  current: () => WorkoutDetail;
  mutate: (fn: (w: WorkoutDetail) => WorkoutDetail) => void;
  /** The screen's save queue: writes run in tap order. */
  enqueue: <T>(job: () => Promise<T>) => Promise<T>;
}

function patchSets(w: WorkoutDetail, sets: Map<string, Partial<WorkoutSet>>): WorkoutDetail {
  return {
    ...w,
    exercises: w.exercises.map((e) =>
      e.sets.some((s) => sets.has(s.id))
        ? { ...e, sets: e.sets.map((s) => (sets.has(s.id) ? { ...s, ...sets.get(s.id) } : s)) }
        : e,
    ),
  };
}

/**
 * Accessories in Entrenando (design/S9 §2): off with `Settings.accessoriesEnabled`, nothing at
 * all. On: starts tracking a workout that was not tracked yet (once), loads the chips and names,
 * and toggles a set the AC-1a way (the set and the pending ones after it).
 */
export function useWorkoutAccessories(
  workout: WorkoutDetail,
  { current, mutate, enqueue }: Options,
): WorkoutAccessories | undefined {
  const repos = useRepositories();
  const services = useServices();
  const enabled = useSettings().accessoriesEnabled;
  const [chips, setChips] = useState<Record<string, Accessory[]>>({});
  const [names, setNames] = useState<Record<string, string>>({});
  const tracking = useRef(false);

  // Switch on and the workout not tracked yet (it started with the switch off): start once.
  const tracked = workout.accessoriesTracked === true;
  const workoutId = workout.id;
  useEffect(() => {
    if (!enabled || tracked || tracking.current) return;
    tracking.current = true;
    void enqueue(async () => {
      const detail = await attempt(() => services.startTrackingAccessories(workoutId));
      if (!detail) return;
      const sets = new Map<string, Partial<WorkoutSet>>();
      for (const e of detail.exercises)
        for (const s of e.sets) sets.set(s.id, { accessoryIds: s.accessoryIds ?? [] });
      mutate((w) => ({ ...patchSets(w, sets), accessoriesTracked: true }));
    });
  }, [enabled, tracked, workoutId, services, enqueue, mutate]);

  const exerciseIds = [...new Set(workout.exercises.map((e) => e.exerciseId))].sort().join(',');
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void (async () => {
      const ids = exerciseIds === '' ? [] : exerciseIds.split(',');
      const [all, lists] = await Promise.all([
        repos.accessories.list({ includeDeleted: true }),
        Promise.all(ids.map((id) => services.getExerciseAccessories(id))),
      ]);
      if (!live) return;
      setNames(Object.fromEntries(all.map((a) => [a.id, a.name])));
      setChips(Object.fromEntries(ids.map((id, i) => [id, lists[i] ?? []])));
    })().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [enabled, exerciseIds, repos, services]);

  if (!enabled) return undefined;

  function onToggle(setId: string, accessoryId: string, on: boolean) {
    // Optimistic: the same rule as setSetAccessory, so the chips answer at once.
    const ex = current().exercises.find((e) => e.sets.some((s) => s.id === setId));
    const from = ex?.sets.find((s) => s.id === setId);
    if (!ex || !from) return;
    const local = new Map<string, Partial<WorkoutSet>>();
    for (const s of ex.sets) {
      if (s.id !== setId && (s.completed || s.setIndex <= from.setIndex)) continue;
      const ids = (s.accessoryIds ?? []).filter((id) => id !== accessoryId);
      local.set(s.id, { accessoryIds: on ? [...ids, accessoryId] : ids });
    }
    mutate((w) => patchSets(w, local));
    void enqueue(async () => {
      const saved = await attempt(() => services.setSetAccessory(setId, accessoryId, on));
      if (!saved) return;
      mutate((w) =>
        patchSets(w, new Map(saved.map((s) => [s.id, { accessoryIds: s.accessoryIds ?? [] }]))),
      );
    });
  }

  function reload(exerciseId: string) {
    void services
      .getExerciseAccessories(exerciseId)
      .then((list) => setChips((c) => ({ ...c, [exerciseId]: list })))
      .catch(() => undefined);
  }

  return { chips, names, onToggle, reload };
}
