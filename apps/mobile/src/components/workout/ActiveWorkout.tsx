import {
  MAX_GROUP_SIZE,
  groupLabels,
  plannedRepsForSet,
  plannedRepsToNumber,
  type PreviousPerformance,
  type RestNotificationState,
  type WeightUnit,
  type WorkoutDetail,
  type WorkoutExerciseDetail,
  type WorkoutSet,
} from '@gym/core';
import { useScreenAwake } from '../../lib/useScreenAwake';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  AppState,
  Dimensions,
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type ScrollViewInstance,
  type TextInputInstance,
} from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { useRepositories, useServices } from '../../data/DataProvider';
import { useWorkoutAccessories } from '../../data/useWorkoutAccessories';
import { ExerciseAccessorySheet } from '../accessories/ExerciseAccessorySheet';
import { firstNameOf } from '../../lib/coach/names';
import { attempt } from '../../lib/errors';
import { inputToKg, inputToReps, weightToInput } from '../../lib/format';
import { haptics } from '../../lib/haptics';
import { isFinishedExercise, reorderedIds, splitUnits } from '../../lib/reorder';
import {
  isUnitDone,
  panelScrollTarget,
  restPlanAfter,
  stepsOf,
  unitKey,
} from '../../lib/groupFlow';
import { restSecondsFor } from '../../lib/rest';
import { STOPWATCH_MAX_SECONDS, stopwatchSeconds } from '../../lib/timeFormat';
import { DEV_KEYBOARD_HEIGHT } from '../../lib/devKeyboard';
import {
  fieldScrollTarget,
  listBottomPadding,
  measureFocusedField,
} from '../../lib/keyboardScroll';
import { timeBar } from '../../lib/timeBar';
import { useKeyboardHeight } from '../../lib/useKeyboardHeight';
import { useNow } from '../../lib/useNow';
import { firstPendingId, prSetIds, sessionSummary, workoutTotals } from '../../lib/workoutStats';
import { colors, radii, space, stroke } from '../../theme';
import { Button } from '../Button';
import { DevKeyboard } from '../DevKeyboard';
import { confirm } from '../ConfirmDialog';
import { ScreenContainer } from '../ScreenContainer';
import { ScreenHeader } from '../ScreenHeader';
import { Text } from '../Text';
import { NoteComposer } from '../NoteComposer';
import { TimeKeyboardBar } from '../TimeKeyboardBar';
import { UNDO_TOAST_MS } from '../Toast';
import { hideUndoToast, showUndoToast } from '../UndoToast';
import { AddExerciseButton, EmptyWorkout } from './EmptyWorkout';
import { ActionSheet } from '../ActionSheet';
import { ExerciseBlock, type ExerciseMode, type SetInput } from './ExerciseBlock';
import { ExerciseMenu } from './ExerciseMenu';
import { GroupDoneRow, GroupRow, GroupTable, type GroupMember } from './GroupTable';
import { RestNotificationPrompt } from './RestNotificationPrompt';
import { RestTimerBar } from './RestTimerBar';
import {
  nextUpAfter,
  useRestNotification,
  useTargetNotification,
  type ActiveRest,
  type RunningSet,
} from './useRestNotification';
import { WorkoutMenu } from './WorkoutMenu';
import { ProgressSegments, WorkoutStats } from './WorkoutProgress';

interface ActiveWorkoutProps {
  initial: WorkoutDetail;
  names: Record<string, string>;
  /** Fixed notes (Exercise.notes) by exercise id; only exercises that have one. */
  notes?: Record<string, string>;
  previous: Record<string, PreviousPerformance | null>;
  /** Historical best e1RM (kg) per exercise id, from finished workouts (for the live PR badge). */
  bests: Record<string, number>;
  routineName?: string;
  /**
   * The program is a coach's (S12): the header says «De Lucía» and each exercise shows what they
   * asked, «Lucía: 3 × 5 · 100 kg», where the plan was (by workout exercise id).
   */
  coach?: { name: string; lines: Record<string, string> };
  unit: WeightUnit;
  restTimerEnabled: boolean;
  /**
   * Exercises whose sets need the kg typed in before ✓ (lib/weightRule). Missing ids complete
   * without kg.
   */
  needsWeight?: Record<string, boolean>;
  /** "time" exercises by id (`usesLoad`: the kg column shows and is required). Others are reps. */
  timed?: Record<string, { usesLoad: boolean }>;
  /** Settings.restNotifications: the end-of-rest notification (design/S6 §6). */
  restNotifications: RestNotificationState;
  /** A free workout that was just started opens the QuickAddSheet once (design/G1-3). */
  openAddOnStart?: boolean;
  /** How long a removal waits for "Deshacer" before it is written (the toast's 5 s). */
  removalDelayMs?: number;
}

/**
 * A set or an exercise the person removed: it is already gone from the screen, but nothing is
 * written until the undo toast expires (the core cannot restore a row without losing its plan link).
 */
type PendingRemoval = { timer: ReturnType<typeof setTimeout> | null } & (
  | { kind: 'set'; set: WorkoutSet; exerciseId: string; index: number }
  | { kind: 'exercise'; exercise: WorkoutExerciseDetail; index: number; wasOpen: boolean }
);

/** Pause so the last row is seen turning green before the exercise folds (design/S3). */
const COLLAPSE_PAUSE_MS = 350;
/** Waits for the fold/unfold layout animation before scrolling to the next exercise. */
const SCROLL_DELAY_MS = 380;
const ADD_REST_SECONDS = 15;
/** Bottom padding of the list so the floating rest bar never covers the last rows. */
const REST_BAR_CLEARANCE = 140;

function buildInputs(workout: WorkoutDetail, unit: WeightUnit): Record<string, SetInput> {
  const out: Record<string, SetInput> = {};
  for (const e of workout.exercises)
    for (const s of e.sets)
      out[s.id] = {
        kg: weightToInput(s.weightKg, unit),
        reps: s.reps === undefined ? '' : String(s.reps),
      };
  return out;
}

/** The wall clock, read only from event handlers (the stopwatch keeps stamps, never ticks). */
function clockMs(): number {
  return Date.now();
}

let restCount = 0;
function restFrom(
  seconds: number,
  next: ActiveRest['next'],
  reason: ActiveRest['reason'] = 'set',
  sigue?: string,
): ActiveRest {
  restCount += 1;
  return {
    id: restCount,
    endsAt: Date.now() + seconds * 1000,
    total: seconds,
    next,
    reason,
    ...(sigue === undefined ? {} : { sigue }),
  };
}

/** setIndex follows the position, as the repositories renumber it after a removal. */
function renumbered(sets: WorkoutSet[]): WorkoutSet[] {
  return sets.map((s, i) => (s.setIndex === i ? s : { ...s, setIndex: i }));
}

function patchSetIn(w: WorkoutDetail, setId: string, patch: Partial<WorkoutSet>): WorkoutDetail {
  return {
    ...w,
    exercises: w.exercises.map((e) => ({
      ...e,
      sets: e.sets.map((s) => (s.id === setId ? { ...s, ...patch } : s)),
    })),
  };
}

export function ActiveWorkout({
  initial,
  names,
  notes,
  previous,
  bests,
  routineName,
  coach,
  unit,
  restTimerEnabled,
  restNotifications,
  needsWeight = {},
  timed = {},
  openAddOnStart = false,
  removalDelayMs = UNDO_TOAST_MS,
}: ActiveWorkoutProps) {
  useScreenAwake();
  const repos = useRepositories();
  const services = useServices();
  const router = useRouter();
  const now = useNow();

  // The latest state also lives in refs: several ✓ taps can land before React re-renders or
  // before the previous save resolves, so every handler reads the refs, never a stale render.
  const [seed] = useState(() => ({
    inputs: buildInputs(initial, unit),
    expanded: firstPendingId(initial),
  }));
  const workoutRef = useRef(initial);
  const inputsRef = useRef(seed.inputs);
  const expandedRef = useRef<string | null>(seed.expanded);
  const [workout, setWorkoutState] = useState(initial);
  const [inputs, setInputsState] = useState(seed.inputs);
  const [expandedId, setExpandedState] = useState<string | null>(seed.expanded);
  const [rest, setRest] = useState<ActiveRest | null>(null);
  // Fixed notes (Exercise.notes) and the NoteComposer that is open, if any (design/S10).
  const [fixedNotes, setFixedNotes] = useState<Record<string, string>>(notes ?? {});
  const [noteFor, setNoteFor] = useState<{
    exerciseId: string;
    name: string;
    kind: 'fixed' | 'today';
    /** The WorkoutExercise whose today's note is being written. */
    weId?: string;
  } | null>(null);
  const restNotice = useRestNotification(rest, restNotifications, (next) => {
    void attempt(() => repos.settings.update({ restNotifications: next }));
  });
  // The set stopwatch (one at a time): only a start stamp, so it survives the app going to the
  // background. Starting it closes the rest, and the notification of that rest goes with it.
  const [running, setRunning] = useState<RunningSet | null>(null);
  const runningRef = useRef<RunningSet | null>(null);
  const runningExercise = running
    ? workout.exercises.find((e) => e.sets.some((s) => s.id === running.setId))
    : undefined;
  useTargetNotification(
    running,
    restNotice.mode,
    names[runningExercise?.exerciseId ?? ''] ?? 'Ejercicio',
  );
  const [timeEditSetId, setTimeEditSetId] = useState<string | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  /** The ⋯ of a group table: its menu, or the list of members to take one out. */
  const [groupMenu, setGroupMenu] = useState<{ groupId: string; step: 'menu' | 'remove' } | null>(
    null,
  );
  const [finishing, setFinishing] = useState(false);
  const [shake, setShake] = useState<{
    setId: string;
    n: number;
    field: 'kg' | 'reps';
  } | null>(null);

  const inputRefs = useRef(new Map<string, TextInputInstance>());
  const pendingFocus = useRef<string | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const blockY = useRef(new Map<string, number>());
  /** The open group's table: y of its card and bottom of its load panel (inside the card). */
  const panelPos = useRef({ cardY: 0, bottom: 0 });
  const scrollPos = useRef({ y: 0, height: 0 });
  const collapseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Saves run one after another, in tap order. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  /** The removal waiting for its "Deshacer" (only one: a new one writes the previous). */
  const pendingRemoval = useRef<PendingRemoval | null>(null);

  function mutateWorkout(fn: (w: WorkoutDetail) => WorkoutDetail) {
    workoutRef.current = fn(workoutRef.current);
    setWorkoutState(workoutRef.current);
  }
  function mutateInputs(setId: string, patch: Partial<SetInput>) {
    inputsRef.current = {
      ...inputsRef.current,
      [setId]: { kg: '', reps: '', ...inputsRef.current[setId], ...patch },
    };
    setInputsState(inputsRef.current);
  }
  function updateRunning(next: RunningSet | null) {
    runningRef.current = next;
    setRunning(next);
  }
  function setExpanded(id: string | null) {
    expandedRef.current = id;
    setExpandedState(id);
  }
  function patchSet(setId: string, patch: Partial<WorkoutSet>) {
    mutateWorkout((w) => patchSetIn(w, setId, patch));
  }
  function patchExercise(id: string, fn: (e: WorkoutExerciseDetail) => WorkoutExerciseDetail) {
    mutateWorkout((w) => ({ ...w, exercises: w.exercises.map((e) => (e.id === id ? fn(e) : e)) }));
  }
  function enqueue<T>(job: () => Promise<T>): Promise<T> {
    const run = queue.current.then(job, job);
    queue.current = run.catch(() => undefined);
    return run;
  }
  const accessories = useWorkoutAccessories(workout, {
    current: () => workoutRef.current,
    mutate: mutateWorkout,
    enqueue,
  });
  /** The exercise whose ExerciseAccessorySheet is open (catalog id + name). */
  const [accessorySheet, setAccessorySheet] = useState<{ id: string; name: string } | null>(null);

  useEffect(
    () => () => {
      if (collapseTimer.current) clearTimeout(collapseTimer.current);
    },
    [],
  );

  // Exercises added or reordered from another screen (picker, reorder sheet) arrive in `initial`
  // when the screen reloads on focus. Merge only the structure: the local sets, inputs and the
  // rest timer stay as they are.
  const structureOf = (w: WorkoutDetail) =>
    [
      w.exercises.map((e) => `${e.id}:${e.order}:${e.groupId ?? ''}`).join(','),
      w.groups
        .map((g) => `${g.id}:${g.restBetweenExercisesSeconds}:${g.restBetweenRoundsSeconds}`)
        .join(','),
    ].join('|');
  function mergeStructure(initial: WorkoutDetail) {
    const local = workoutRef.current;
    if (structureOf(local) === structureOf(initial)) return;
    const mine = new Map(local.exercises.map((e) => [e.id, e]));
    // An exercise waiting for its "Deshacer" is still in the database but gone from the screen.
    const hidden = pendingRemoval.current?.kind === 'exercise' ? pendingRemoval.current : null;
    const incoming = initial.exercises.filter((e) => e.id !== hidden?.exercise.id);
    const added = incoming.filter((e) => !mine.has(e.id));
    // Exercises that just joined a group: the group opens on the first of them.
    const grouped = incoming.find(
      (e) => e.groupId !== undefined && mine.get(e.id)?.groupId === undefined && mine.has(e.id),
    );
    mutateWorkout((w) => ({
      ...w,
      groups: initial.groups,
      exercises: incoming.map((e) => {
        const current = mine.get(e.id);
        return current ? { ...current, order: e.order, groupId: e.groupId } : e;
      }),
    }));
    if (grouped) setExpanded(grouped.id);
    if (added.length > 0) {
      inputsRef.current = {
        ...buildInputs({ ...initial, exercises: added }, unit),
        ...inputsRef.current,
      };
      setInputsState(inputsRef.current);
      // Nothing open (e.g. the first exercise of a free workout, or everything done) or the open
      // one is finished: the one just added becomes the open one, first set framed, no keyboard
      // (design/S6 §1 decision 4, S7 §5). With sets pending, it stays "Siguiente".
      const openEx = local.exercises.find((e) => e.id === expandedRef.current);
      const openFinished = openEx !== undefined && isFinishedExercise(openEx);
      if (expandedRef.current === null || openFinished) {
        const target = added[0]!.id;
        setExpanded(target);
        setTimeout(() => {
          const y = blockY.current.get(target);
          if (y !== undefined)
            scrollRef.current?.scrollTo({ y: Math.max(0, y - space.md), animated: true });
        }, SCROLL_DELAY_MS);
      }
    }
    // The open exercise was replaced (picker in replace mode): open what took its place.
    const open = expandedRef.current;
    if (open !== null && !incoming.some((e) => e.id === open))
      setExpanded(added[0]?.id ?? firstPendingId({ ...initial, exercises: incoming }));
  }

  // Every reload of `initial` is compared with what the screen shows NOW, not with the previous
  // `initial`: the screen changes the structure by itself too («Sacar del grupo», «Desagrupar»,
  // mover), so a reload that equals the old `initial` can still differ from the screen. The data
  // is the one source of truth for groups; `mergeStructure` returns at once when they agree.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => mergeStructure(initial), [initial]);

  function registerRef(key: string, el: TextInputInstance | null) {
    if (!el) {
      inputRefs.current.delete(key);
      return;
    }
    inputRefs.current.set(key, el);
    if (pendingFocus.current === key) {
      pendingFocus.current = null;
      el.focus();
    }
  }
  function focusKey(key: string) {
    const el = inputRefs.current.get(key);
    if (el) el.focus();
    else pendingFocus.current = key;
  }

  /** Persist the typed kg/reps of a set (called on blur). */
  function persist(setId: string) {
    const input = inputsRef.current[setId];
    // A removed set (waiting for its "Deshacer") is not saved again.
    const exists = workoutRef.current.exercises.some((e) => e.sets.some((s) => s.id === setId));
    if (!input || !exists) return Promise.resolve();
    const weightKg = inputToKg(input.kg, unit);
    const reps = inputToReps(input.reps);
    return enqueue(async () => {
      const updated = await attempt(() =>
        repos.workouts.updateSet(setId, { weightKg: weightKg ?? null, reps: reps ?? null }),
      );
      // A completed set keeps its optimistic values until completeSet resolves.
      const stillPending = workoutRef.current.exercises.some((e) =>
        e.sets.some((s) => s.id === setId && !s.completed),
      );
      if (updated && stillPending)
        patchSet(setId, { weightKg: updated.weightKg, reps: updated.reps });
    });
  }

  /** Saves every set whose typed values differ from what is stored (nothing is lost on exit). */
  async function flushAll() {
    const writes: Promise<unknown>[] = [];
    for (const ex of workoutRef.current.exercises)
      for (const s of ex.sets) {
        const input = inputsRef.current[s.id];
        if (!input) continue;
        const weightKg = inputToKg(input.kg, unit);
        const reps = inputToReps(input.reps);
        const sameWeight =
          weightKg === s.weightKg ||
          (weightKg !== undefined &&
            s.weightKg !== undefined &&
            Math.abs(weightKg - s.weightKg) < 0.001);
        if (sameWeight && reps === s.reps) continue;
        writes.push(persist(s.id));
      }
    await Promise.all(writes);
  }

  /** Folds the finished exercise and opens the next one (after a short pause). */
  function scheduleCollapse(exerciseId: string) {
    if (collapseTimer.current) clearTimeout(collapseTimer.current);
    haptics.medium();
    collapseTimer.current = setTimeout(() => {
      collapseTimer.current = null;
      const w = workoutRef.current;
      const idx = w.exercises.findIndex((e) => e.id === exerciseId);
      const ex = w.exercises[idx];
      // Something was undone, or the person opened another exercise meanwhile: leave it. A group
      // folds as one: any of its members can be the open one.
      if (
        !ex ||
        unitKey(w, expandedRef.current) !== unitKey(w, exerciseId) ||
        !isUnitDone(w, exerciseId)
      )
        return;
      const nextId = firstPendingId(w, idx);
      setExpanded(nextId);
      if (!nextId) return;
      // No keyboard here: the next exercise just opens with its first pending set framed.
      setTimeout(() => {
        const y = blockY.current.get(nextId);
        if (y !== undefined)
          scrollRef.current?.scrollTo({ y: Math.max(0, y - space.md), animated: true });
      }, SCROLL_DELAY_MS);
    }, COLLAPSE_PAUSE_MS);
  }

  /** Every completed set (also the last one) starts, or restarts, the rest of its exercise. */
  function startRestAfter(ex: WorkoutExerciseDetail, setId: string) {
    // With groups the rest and what comes next follow the execution order (S8 §2); without them
    // it is the exercise's own rest and the next set of the list, as always.
    const plan =
      workoutRef.current.groups.length > 0 ? restPlanAfter(workoutRef.current, setId, names) : null;
    const restFor = plan ? plan.seconds : restSecondsFor(ex);
    // "Sin descanso" (0) shows no bar, and drops a bar left over from the previous exercise.
    if (restTimerEnabled) {
      const started =
        restFor > 0
          ? plan
            ? restFrom(restFor, plan.next, plan.reason, plan.sigue)
            : restFrom(restFor, nextUpAfter(workoutRef.current, ex.id, names))
          : null;
      setRest(started);
      if (started) restNotice.restStarted(started.id);
    }
  }

  /** Planned seconds of the set at `index` (a set beyond the plan repeats the last one). */
  function plannedSecondsFor(ex: WorkoutExerciseDetail, index: number): number | undefined {
    const list = ex.plannedSetDurations ?? [];
    return list[index] ?? list[list.length - 1];
  }

  /** ▶: starts the set's stopwatch. One clock at a time: the rest closes, and its notification. */
  function startSet(setId: string) {
    if (runningRef.current) return;
    const ex = workoutRef.current.exercises.find((e) => e.sets.some((s) => s.id === setId));
    const idx = ex?.sets.findIndex((s) => s.id === setId) ?? -1;
    const set = ex?.sets[idx];
    if (!ex || !set || set.completed) return;
    TextInput.State?.currentlyFocusedInput?.()?.blur(); // absent on web
    Keyboard.dismiss();
    haptics.light();
    setRest(null);
    updateRunning({ setId, startedAt: clockMs(), targetSeconds: plannedSecondsFor(ex, idx) });
  }

  /**
   * Completes a timed set with `seconds` (the stopwatch, or a typed time). With a load and no kg
   * the set is not completed: the kg field shakes, the same as a reps exercise.
   */
  function completeTimedSet(setId: string, seconds: number) {
    const w = workoutRef.current;
    const exIndex = w.exercises.findIndex((e) => e.sets.some((s) => s.id === setId));
    const ex = w.exercises[exIndex];
    const setIdx = ex?.sets.findIndex((s) => s.id === setId) ?? -1;
    const set = ex?.sets[setIdx];
    const config = ex ? timed[ex.exerciseId] : undefined;
    if (!ex || !set || !config || set.completed) return;

    const input = inputsRef.current[setId] ?? { kg: '', reps: '' };
    const weightKg = config.usesLoad ? inputToKg(input.kg, unit) : undefined;
    if (config.usesLoad && weightKg === undefined) {
      haptics.warning();
      setShake((s) => ({ setId, n: (s?.n ?? 0) + 1, field: 'kg' }));
      focusKey(`${setId}:kg`);
      return;
    }
    const durationSeconds = Math.min(Math.max(Math.round(seconds), 1), STOPWATCH_MAX_SECONDS);
    haptics.success();
    if (runningRef.current?.setId === setId) updateRunning(null);

    const completedAt = new Date().toISOString();
    patchSet(setId, { weightKg, durationSeconds, completed: true, completedAt });

    // Carry the load over to the next empty set so it is prefilled.
    const next = ex.sets[setIdx + 1];
    if (next && !next.completed && weightKg !== undefined && !inputsRef.current[next.id]?.kg) {
      mutateInputs(next.id, { kg: weightToInput(weightKg, unit) });
      patchSet(next.id, { weightKg });
      void enqueue(() => attempt(() => repos.workouts.updateSet(next.id, { weightKg })));
    }

    TextInput.State?.currentlyFocusedInput?.()?.blur(); // absent on web
    Keyboard.dismiss();
    startRestAfter(ex, setId);
    if (isUnitDone(workoutRef.current, ex.id)) scheduleCollapse(ex.id);

    void enqueue(async () => {
      const updated = await attempt(() =>
        services.completeSet(setId, { weightKg, durationSeconds }),
      );
      if (updated) patchSet(setId, { weightKg: updated.weightKg, durationSeconds });
      else patchSet(setId, { completed: false, completedAt: undefined });
    });
  }

  /** "Listo": the elapsed seconds, from the start stamp (1..3600), complete the set. */
  function finishSet(setId: string) {
    const current = runningRef.current;
    if (!current || current.setId !== setId) return;
    // With a load and no kg the set is not completed and the stopwatch keeps running.
    completeTimedSet(setId, stopwatchSeconds(current.startedAt, clockMs()));
  }

  /** "Siguiente" of the time keyboard bar: the next pending set of the exercise opens its TIEMPO cell. */
  function nextTime(setId: string) {
    const ex = workoutRef.current.exercises.find((e) => e.sets.some((s) => s.id === setId));
    if (!ex) return;
    const at = ex.sets.findIndex((s) => s.id === setId);
    const next = ex.sets.slice(at + 1).find((s) => !s.completed);
    if (next) setTimeEditSetId(next.id);
  }

  /** A time typed in the TIEMPO cell: a pending set completes with it, a done one is corrected. */
  function commitTime(setId: string, seconds: number) {
    const ex = workoutRef.current.exercises.find((e) => e.sets.some((s) => s.id === setId));
    const set = ex?.sets.find((s) => s.id === setId);
    if (!ex || !set) return;
    if (!set.completed) {
      completeTimedSet(setId, seconds);
      return;
    }
    patchSet(setId, { durationSeconds: seconds });
    void enqueue(() =>
      attempt(() => repos.workouts.updateSet(setId, { durationSeconds: seconds })),
    );
  }

  function toggleComplete(setId: string) {
    const w = workoutRef.current;
    const exIndex = w.exercises.findIndex((e) => e.sets.some((s) => s.id === setId));
    const ex = w.exercises[exIndex];
    const setIdx = ex?.sets.findIndex((s) => s.id === setId) ?? -1;
    const set = ex?.sets[setIdx];
    if (!ex || !set) return;

    if (set.completed) {
      patchSet(setId, { completed: false, completedAt: undefined });
      void enqueue(async () => {
        const updated = await attempt(() => services.uncompleteSet(setId));
        if (!updated) patchSet(setId, { completed: true, completedAt: set.completedAt });
      });
      return;
    }

    // A timed set completes only with "Listo" or a typed time, never with a bare tap.
    if (timed[ex.exerciseId]) return;

    const input = inputsRef.current[setId] ?? { kg: '', reps: '' };
    const weightKg = inputToKg(input.kg, unit);
    // Empty kg on a loaded exercise (dumbbells, barbell, machine…): not completed, the kg field
    // shakes and gets focus, the same as reps with nothing planned. Bodyweight completes as is.
    if (weightKg === undefined && needsWeight[ex.exerciseId]) {
      haptics.warning();
      setShake((s) => ({ setId, n: (s?.n ?? 0) + 1, field: 'kg' }));
      focusKey(`${setId}:kg`);
      return;
    }
    let reps = inputToReps(input.reps);
    if (reps === undefined) {
      // Empty reps: complete with this set's planned number ("10"); a range ("8-10") or AMRAP has
      // none, so the set is NOT completed: the reps field shakes, gets focus and a warning buzzes.
      const planned = plannedRepsToNumber(
        plannedRepsForSet(ex.plannedSetReps, setIdx) || ex.plannedReps,
      );
      if (planned === null) {
        haptics.warning();
        setShake((s) => ({ setId, n: (s?.n ?? 0) + 1, field: 'reps' }));
        focusKey(`${setId}:reps`);
        return;
      }
      reps = planned;
    }

    // Optimistic: the set is completed right now, before anything is saved.
    const completedAt = new Date().toISOString();
    patchSet(setId, { weightKg, reps, completed: true, completedAt });
    mutateInputs(setId, { reps: reps === undefined ? '' : String(reps) });

    // Carry the weight over to the next empty set so it is prefilled.
    const next = ex.sets[setIdx + 1];
    if (next && !next.completed && weightKg !== undefined && !inputsRef.current[next.id]?.kg) {
      mutateInputs(next.id, { kg: weightToInput(weightKg, unit) });
      patchSet(next.id, { weightKg });
      void enqueue(() => attempt(() => repos.workouts.updateSet(next.id, { weightKg })));
    }

    // Live PR: heavier e1RM than anything in the exercise's history.
    const after = workoutRef.current.exercises[exIndex];
    if (after && prSetIds(after, bests[ex.exerciseId] ?? 0).has(setId)) haptics.heavy();

    // Close the keyboard (its blur saves the typed values) so the rest bar is visible below.
    TextInput.State?.currentlyFocusedInput?.()?.blur(); // absent on web
    Keyboard.dismiss();

    // Every ✓ (also the last set) starts, or restarts, the rest. The next pending set only gets
    // the visual focus frame (focusSetId); its input is not focused.
    startRestAfter(ex, setId);

    if (isUnitDone(workoutRef.current, ex.id)) scheduleCollapse(ex.id);

    void enqueue(async () => {
      const updated = await attempt(() => services.completeSet(setId, { weightKg, reps }));
      if (updated) patchSet(setId, { weightKg: updated.weightKg, reps: updated.reps });
      else patchSet(setId, { completed: false, completedAt: undefined });
    });
  }

  async function addSet(ex: WorkoutExerciseDetail) {
    const created = await enqueue(() => attempt(() => repos.workouts.addSet(ex.id)));
    if (!created) return;
    patchExercise(ex.id, (e) => ({ ...e, sets: [...e.sets, created] }));
    mutateInputs(created.id, { kg: weightToInput(created.weightKg, unit), reps: '' });
    setExpanded(ex.id);
  }

  /** Puts a removed set or exercise back on the screen (undo, or the write failed). */
  function restoreLocal(p: PendingRemoval) {
    if (p.kind === 'set') {
      patchExercise(p.exerciseId, (e) => {
        const sets = [...e.sets];
        sets.splice(Math.min(p.index, sets.length), 0, p.set);
        return { ...e, sets: renumbered(sets) };
      });
      return;
    }
    mutateWorkout((w) => {
      const list = [...w.exercises];
      list.splice(Math.min(p.index, list.length), 0, p.exercise);
      return { ...w, exercises: list.map((e, i) => (e.order === i ? e : { ...e, order: i })) };
    });
    if (p.wasOpen) setExpanded(p.exercise.id);
  }

  /** Writes the removal to the database (timer, a newer removal, finishing, leaving). */
  function commitRemoval(p: PendingRemoval): Promise<void> {
    if (p.timer) clearTimeout(p.timer);
    if (pendingRemoval.current === p) pendingRemoval.current = null;
    return enqueue(async () => {
      const ok = await attempt(async () => {
        if (p.kind === 'set') await repos.workouts.removeSet(p.set.id);
        else await repos.workouts.removeWorkoutExercise(p.exercise.id);
        return true;
      });
      if (!ok) restoreLocal(p);
      // The database renumbers the exercises that stay.
      else if (p.kind === 'exercise')
        mutateWorkout((w) => ({
          ...w,
          exercises: w.exercises.map((e, i) => ({ ...e, order: i })),
        }));
    });
  }

  /** Writes the waiting removal right now (nothing is left behind when the screen is done). */
  function flushRemoval(): Promise<void> {
    const p = pendingRemoval.current;
    if (!p) return Promise.resolve();
    // Written before the toast expired: its "Deshacer" could no longer undo anything.
    hideUndoToast();
    return commitRemoval(p);
  }

  // Persist pending edits and removals when the app goes to the background, and the removal
  // that is still waiting for its "Deshacer" if the screen goes away.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') return;
      void flushAll();
      void flushRemoval();
    });
    return () => {
      sub.remove();
      void flushRemoval();
    };
    // flushAll and flushRemoval only read refs and stable props.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function undoRemoval(p: PendingRemoval) {
    // Already written (another removal, finishing, a sheet opened): nothing to undo.
    if (pendingRemoval.current !== p) return;
    if (p.timer) clearTimeout(p.timer);
    pendingRemoval.current = null;
    restoreLocal(p);
  }

  /** The row is already gone from the screen; the toast offers "Deshacer" and then it is written. */
  function beginRemoval(p: PendingRemoval, message: string) {
    const previous = pendingRemoval.current;
    if (previous) void commitRemoval(previous);
    pendingRemoval.current = p;
    p.timer = setTimeout(() => void commitRemoval(p), removalDelayMs);
    showUndoToast({ message, onUndo: () => undoRemoval(p) });
  }

  /** Swipe, or the "Quitar serie" accessibility action. The last set of an exercise removes the exercise. */
  function removeSet(setId: string) {
    const ex = workoutRef.current.exercises.find((e) => e.sets.some((s) => s.id === setId));
    const set = ex?.sets.find((s) => s.id === setId);
    if (!ex || !set) return;
    if (ex.sets.length === 1) {
      void removeExercise(ex);
      return;
    }
    const index = ex.sets.indexOf(set);
    if (runningRef.current?.setId === setId) updateRunning(null);
    patchExercise(ex.id, (e) => ({ ...e, sets: renumbered(e.sets.filter((s) => s.id !== setId)) }));
    // Removing the only pending set leaves the exercise finished: fold it like a ✓ would.
    const left = workoutRef.current.exercises.find((e) => e.id === ex.id);
    if (left && expandedRef.current === ex.id && isUnitDone(workoutRef.current, ex.id))
      scheduleCollapse(ex.id);
    beginRemoval({ kind: 'set', set, exerciseId: ex.id, index, timer: null }, 'Serie quitada');
  }

  async function removeExercise(ex: WorkoutExerciseDetail) {
    const name = names[ex.exerciseId] ?? 'Ejercicio';
    const done = ex.sets.filter((s) => s.completed).length;
    if (done > 0) {
      const ok = await confirm({
        title: `¿Quitar ${name}?`,
        message: `${done === 1 ? 'Se pierde la serie que ya hiciste' : `Se pierden las ${done} series que ya hiciste`} de este ejercicio.`,
        confirmLabel: 'Quitar',
        cancelLabel: 'Cancelar',
        destructive: true,
      });
      if (!ok) return;
    }
    const index = workoutRef.current.exercises.findIndex((e) => e.id === ex.id);
    const current = workoutRef.current.exercises[index];
    if (!current) return;
    const wasOpen = expandedRef.current === ex.id;
    if (ex.sets.some((x) => x.id === runningRef.current?.setId)) updateRunning(null);
    mutateWorkout((w) => ({ ...w, exercises: w.exercises.filter((e) => e.id !== ex.id) }));
    if (wasOpen) setExpanded(firstPendingId(workoutRef.current, index - 1));
    beginRemoval(
      { kind: 'exercise', exercise: current, index, wasOpen, timer: null },
      `${name} quitado`,
    );
  }

  /**
   * Moves a pending exercise (or its whole group) one place; finished ones stay on top like in the
   * reorder sheet. The data refuses an order that splits a group, so units move, never members.
   */
  function moveExercise(ex: WorkoutExerciseDetail, delta: -1 | 1) {
    const list = workoutRef.current.exercises;
    const ids = reorderedIds(list, ex.id, delta);
    if (!ids) return;
    const byId = new Map(list.map((e) => [e.id, e]));
    mutateWorkout((w) => ({
      ...w,
      exercises: ids.map((id, order) => ({ ...byId.get(id)!, order })),
    }));
    // An exercise waiting for its "Deshacer" is still in the database: keep it where it was.
    const waiting = pendingRemoval.current?.kind === 'exercise' ? pendingRemoval.current : null;
    if (waiting) ids.splice(Math.min(waiting.index, ids.length), 0, waiting.exercise.id);
    void enqueue(async () => {
      const ok = await attempt(async () => {
        await repos.workouts.reorderWorkoutExercises(workout.id, ids);
        return true;
      });
      // Refused or failed: the screen goes back to what is stored.
      if (!ok) await reloadGroups();
    });
  }

  /** Opens the picker in single-select mode; the new exercise takes the place of this one. */
  async function replaceExercise(ex: WorkoutExerciseDetail) {
    const name = names[ex.exerciseId] ?? 'Ejercicio';
    const done = ex.sets.filter((s) => s.completed).length;
    if (done > 0) {
      const ok = await confirm({
        title: `¿Reemplazar ${name}?`,
        message: `${done === 1 ? 'Se pierde la serie que ya hiciste' : `Se pierden las ${done} series que ya hiciste`} de este ejercicio.`,
        confirmLabel: 'Reemplazar',
        cancelLabel: 'Cancelar',
        destructive: true,
      });
      if (!ok) return;
    }
    await flushRemoval();
    await flushAll();
    const current = workoutRef.current.exercises.find((e) => e.id === ex.id);
    if (!current) return;
    router.push({
      pathname: '/elegir-ejercicio',
      params: {
        workoutId: workoutRef.current.id,
        afterOrder: String(current.order),
        replaceId: current.id,
      },
    });
  }

  async function toggleSkip(ex: WorkoutExerciseDetail) {
    const skipped = !ex.skipped;
    const updated = await enqueue(() =>
      attempt(() => repos.workouts.updateWorkoutExercise(ex.id, { skipped })),
    );
    if (!updated) return;
    patchExercise(ex.id, (e) => ({ ...e, skipped }));
    if (skipped && expandedRef.current === ex.id) {
      const idx = workoutRef.current.exercises.findIndex((e) => e.id === ex.id);
      setExpanded(firstPendingId(workoutRef.current, idx));
    } else if (!skipped) {
      setExpanded(ex.id);
    }
  }

  /** Opens the GroupWithSheet (S8 §3): new group with this exercise, add to a group, or its rests. */
  async function openGroupSheet(params: {
    mode: 'new' | 'add' | 'rests';
    exerciseId?: string;
    groupId?: string;
  }) {
    await flushRemoval();
    await flushAll();
    router.push({
      pathname: '/agrupar-con',
      params: { workoutId: workoutRef.current.id, ...params },
    });
  }

  /** Re-reads the structure after a group change: the focus follows the execution order again. */
  async function reloadGroups() {
    await queue.current;
    const fresh = await attempt(() => repos.workouts.getById(workoutRef.current.id));
    if (fresh) mergeStructure(fresh);
  }

  async function removeFromGroup(exerciseId: string) {
    const ok = await enqueue(() =>
      attempt(async () => {
        await repos.workouts.removeFromWorkoutGroup(exerciseId);
        return true;
      }),
    );
    if (ok) await reloadGroups();
  }

  async function ungroup(groupId: string) {
    const ok = await enqueue(() =>
      attempt(async () => {
        await repos.workouts.deleteWorkoutGroup(groupId);
        return true;
      }),
    );
    if (!ok) return;
    await reloadGroups();
  }

  /** Deletes the workout in progress for real (it never reached the history) and goes to Hoy. */
  async function discardNow() {
    await flushRemoval();
    await queue.current;
    const done = await attempt(async () => {
      await repos.workouts.discard(workoutRef.current.id);
      return true;
    });
    if (done) router.dismissAll();
  }

  async function discard() {
    const { doneSets } = workoutTotals(workoutRef.current);
    // Nothing completed: nothing to lose, discard right away.
    if (doneSets > 0) {
      const ok = await confirm({
        title: `¿Descartar ${workoutRef.current.name}?`,
        message: `${doneSets === 1 ? 'Se borra la serie' : `Se borran las ${doneSets} series`} que cargaste hoy y no queda en el historial.${workoutRef.current.kind === 'free' ? '' : ' La rutina no cambia.'}`,
        confirmLabel: 'Descartar',
        cancelLabel: 'Seguir',
        destructive: true,
      });
      if (!ok) return;
    }
    await discardNow();
  }

  /** The exercise in progress, or the next pending one: new exercises enter right after it. */
  function currentExercise(): WorkoutExerciseDetail | undefined {
    const list = workoutRef.current.exercises;
    return (
      list.find((e) => e.id === expandedRef.current && !e.skipped) ??
      list.find((e) => !e.skipped && e.sets.some((s) => !s.completed)) ??
      list[list.length - 1]
    );
  }

  async function addExercise() {
    await flushRemoval();
    await flushAll();
    const current = currentExercise();
    router.push({
      pathname: '/agregar-ejercicio',
      params: {
        workoutId: workoutRef.current.id,
        ...(current ? { afterOrder: String(current.order) } : {}),
      },
    });
  }

  // The sheet opens by itself the first time a free workout starts empty.
  const autoOpened = useRef(false);
  useEffect(() => {
    if (!openAddOnStart || autoOpened.current) return;
    autoOpened.current = true;
    if (workoutRef.current.kind === 'free' && workoutRef.current.exercises.length === 0)
      void addExercise();
    // Once per mount; addExercise reads refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function reorderExercises() {
    await flushRemoval();
    await flushAll();
    router.push({
      pathname: '/reordenar/[workoutId]',
      params: { workoutId: workoutRef.current.id },
    });
  }

  async function finish() {
    // Nothing to save: offer to discard instead of keeping an empty workout in the history.
    if (workoutTotals(workoutRef.current).doneSets === 0) {
      const ok = await confirm({
        title: 'No hay nada para guardar',
        message: 'Todavía no completaste ninguna serie. ¿Lo descartamos o seguís entrenando?',
        confirmLabel: 'Descartar',
        cancelLabel: 'Seguir',
        destructive: true,
      });
      if (ok) await discardNow();
      return;
    }
    const pending = workoutRef.current.exercises
      .filter((e) => !e.skipped)
      .reduce((n, e) => n + e.sets.filter((s) => !s.completed).length, 0);
    if (pending > 0) {
      const ok = await confirm({
        title: 'Finalizar entrenamiento',
        message: `Te quedan ${pending} ${pending === 1 ? 'serie' : 'series'} sin completar. ¿Finalizar igual?`,
        confirmLabel: 'Finalizar',
        cancelLabel: 'Seguir',
      });
      if (!ok) return;
    }
    setFinishing(true);
    // The removals are written first, so the totals and the summary's plan diff are right.
    await flushRemoval();
    await flushAll();
    await queue.current;
    const done = await attempt(() => services.finishWorkout(workoutRef.current.id));
    setFinishing(false);
    if (done)
      router.replace({
        pathname: '/resumen/[workoutId]',
        // `fresh`: just finished, so the Resumen shows the margin box (design/A7 phone 2).
        params: { workoutId: workoutRef.current.id, fresh: '1' },
      });
  }

  function addRest() {
    if (!rest) return;
    const endsAt = Math.max(Date.now(), rest.endsAt) + ADD_REST_SECONDS * 1000;
    setRest({
      ...rest,
      endsAt,
      total: Math.max(rest.total, Math.ceil((endsAt - Date.now()) / 1000)),
    });
  }

  const elapsed = (now - Date.parse(workout.startedAt)) / 1000;
  const menuExercise = workout.exercises.find((e) => e.id === menuId);
  // Finished exercises stay on top: only the others move, among themselves.
  const movable = splitUnits(workout.exercises).pending;
  const menuPosition = movable.findIndex((u) => u.some((e) => e.id === menuId));
  const totals = workoutTotals(workout);

  // Mode of every exercise: the open one, finished ones, the next pending one and the rest.
  const openIndex = workout.exercises.findIndex((e) => e.id === expandedId && !e.skipped);
  const openExercise = openIndex >= 0 ? workout.exercises[openIndex] : undefined;
  const openGroupId = openExercise?.groupId;
  const collapsedPending = workout.exercises
    .map((e, i) => ({ e, i }))
    .filter(
      ({ e, i }) =>
        !e.skipped &&
        i !== openIndex &&
        (e.groupId === undefined || e.groupId !== openGroupId) &&
        e.sets.some((s) => !s.completed),
    );
  const nextId = (collapsedPending.find(({ i }) => i > openIndex) ?? collapsedPending[0])?.e.id;
  // Groups: the focus is the next pending step of the execution order, not of the list (S8 §2).
  const groupInfo = new Map(
    groupLabels(workout.exercises, workout.groups).map((g) => [g.groupId, g]),
  );
  const allSteps = groupInfo.size > 0 ? stepsOf(workout) : [];
  const doneSetIds = new Set(
    workout.exercises.flatMap((e) => e.sets.filter((s) => s.completed).map((s) => s.id)),
  );
  const focusSetId =
    openGroupId !== undefined && groupInfo.has(openGroupId)
      ? (allSteps.find((st) => st.groupId === openGroupId && !doneSetIds.has(st.setId))?.setId ??
        null)
      : (openExercise?.sets.find((s) => !s.completed)?.id ?? null);
  const allDone =
    totals.totalSets > 0 &&
    totals.doneSets === totals.totalSets &&
    expandedId === null &&
    !finishing;

  function modeOf(e: WorkoutExerciseDetail): ExerciseMode {
    if (e.skipped) return 'skipped';
    if (e.id === expandedId) return 'expanded';
    if (!e.sets.some((s) => !s.completed) && e.sets.length > 0) return 'done';
    return e.id === nextId ? 'next' : 'later';
  }

  function renderGroup(groupId: string, key: string) {
    const info = groupInfo.get(groupId)!;
    const group = workout.groups.find((g) => g.id === groupId)!;
    const all = workout.exercises.filter((e) => e.groupId === groupId);
    const members: GroupMember[] = all
      .filter((e) => !e.skipped)
      .map((e) => ({
        exercise: e,
        label: info.memberLabels[e.id] ?? info.letter,
        name: names[e.exerciseId] ?? 'Ejercicio',
        timed: timed[e.exerciseId],
        previous: previous[e.exerciseId],
        pinnedNote: fixedNotes[e.exerciseId],
      }));
    const steps = allSteps.filter((st) => st.groupId === groupId);
    const rounds = steps[0]?.rounds ?? 0;
    const layoutY = (y: number) => {
      all.forEach((e) => blockY.current.set(e.id, y));
      if (open) panelPos.current.cardY = y;
    };
    const firstId = members[0]?.exercise.id ?? all[0]!.id;
    const open = openGroupId === groupId;
    const done = steps.length > 0 && steps.every((st) => doneSetIds.has(st.setId));
    const open_ = () => {
      void flushAll();
      setExpanded(
        members.find((m) => m.exercise.sets.some((s) => !s.completed))?.exercise.id ?? firstId,
      );
    };
    let block;
    if (members.length === 0) block = null;
    else if (open)
      block = (
        <GroupTable
          kind={info.kind}
          letter={info.letter}
          members={members}
          steps={steps}
          restBetweenExercisesSeconds={group.restBetweenExercisesSeconds}
          restBetweenRoundsSeconds={group.restBetweenRoundsSeconds}
          unit={unit}
          inputs={inputs}
          running={running}
          shake={shake}
          onCollapse={() => {
            void flushAll();
            setExpanded(null);
          }}
          onOpenMenu={() => setGroupMenu({ groupId, step: 'menu' })}
          onPanelBottom={(b) => {
            panelPos.current.bottom = b;
          }}
          onStartSet={startSet}
          onFinishSet={finishSet}
          onCommitTime={commitTime}
          onToggleComplete={toggleComplete}
          onChangeKg={(id, t) => mutateInputs(id, { kg: t })}
          onChangeReps={(id, t) => mutateInputs(id, { reps: t })}
          onBlurSet={persist}
          registerRef={registerRef}
          onBlockLayout={layoutY}
          accessories={accessories}
          onEditNote={(m) =>
            setNoteFor({ exerciseId: m.exercise.exerciseId, name: m.name, kind: 'fixed' })
          }
          onEditTodayNote={(m) =>
            setNoteFor({
              exerciseId: m.exercise.exerciseId,
              name: m.name,
              kind: 'today',
              weId: m.exercise.id,
            })
          }
        />
      );
    else if (done)
      block = (
        <GroupDoneRow
          kind={info.kind}
          letter={info.letter}
          rounds={rounds}
          members={members}
          unit={unit}
          onOpen={open_}
          onBlockLayout={layoutY}
        />
      );
    else
      block = (
        <GroupRow
          kind={info.kind}
          letter={info.letter}
          members={members}
          rounds={rounds}
          next={all.some((e) => e.id === nextId)}
          onOpen={open_}
          onBlockLayout={layoutY}
        />
      );
    return (
      <View key={key} style={styles.groupStack}>
        {block}
        {all.filter((e) => e.skipped).map((e) => renderExercise(e, workout.exercises.indexOf(e)))}
      </View>
    );
  }

  function renderExercise(e: WorkoutExerciseDetail, i: number) {
    return (
      <ExerciseBlock
        key={e.id}
        exercise={e}
        name={names[e.exerciseId] ?? 'Ejercicio'}
        // AGREGADO only makes sense against a plan: in a free workout every exercise is added.
        added={workout.kind === 'routine' && e.origin === 'added'}
        position={i}
        count={workout.exercises.length}
        mode={modeOf(e)}
        coachLine={coach?.lines[e.id]}
        previous={previous[e.exerciseId]}
        unit={unit}
        inputs={inputs}
        pinnedNote={fixedNotes[e.exerciseId]}
        todayNote={e.note}
        onEditNote={() =>
          setNoteFor({
            exerciseId: e.exerciseId,
            name: names[e.exerciseId] ?? 'Ejercicio',
            kind: 'fixed',
          })
        }
        onEditTodayNote={() =>
          setNoteFor({
            exerciseId: e.exerciseId,
            name: names[e.exerciseId] ?? 'Ejercicio',
            kind: 'today',
            weId: e.id,
          })
        }
        timed={timed[e.exerciseId]}
        running={running}
        onStartSet={startSet}
        onFinishSet={finishSet}
        onCommitTime={commitTime}
        timeEditSetId={timeEditSetId}
        onNextTime={nextTime}
        onTimeEditStarted={() => setTimeEditSetId(null)}
        shake={shake}
        prSets={prSetIds(e, bests[e.exerciseId] ?? 0)}
        focusSetId={e.id === expandedId ? focusSetId : null}
        onToggleExpand={() => {
          void flushAll();
          setExpanded(expandedRef.current === e.id ? null : e.id);
        }}
        onOpenMenu={() => setMenuId(e.id)}
        onAddSet={() => void addSet(e)}
        onRemoveSet={removeSet}
        onChangeKg={(id, t) => mutateInputs(id, { kg: t })}
        onChangeReps={(id, t) => mutateInputs(id, { reps: t })}
        onBlurSet={persist}
        onToggleComplete={toggleComplete}
        registerRef={registerRef}
        focusKey={focusKey}
        onBlockLayout={(y) => blockY.current.set(e.id, y)}
        accessories={accessories}
      />
    );
  }

  // A group's load panel must not hide under the floating rest bar: after every step (the focus
  // moves, a rest starts) scroll it into view, only when it is hidden. Ungrouped exercises scroll
  // as before.
  async function saveFixedNote(exerciseId: string, text: string | null) {
    const before = fixedNotes[exerciseId];
    if ((before ?? null) === text) return;
    setFixedNotes((cur) => {
      const next = { ...cur };
      if (text === null) delete next[exerciseId];
      else next[exerciseId] = text;
      return next;
    });
    try {
      await repos.exercises.setNotes(exerciseId, text);
    } catch {
      // Back to what was stored: the person sees the note did not take.
      setFixedNotes((cur) => {
        const next = { ...cur };
        if (before === undefined) delete next[exerciseId];
        else next[exerciseId] = before;
        return next;
      });
    }
  }

  /** Today's note (WorkoutExercise.note): shown at once, saved in tap order, undone if it fails. */
  async function saveTodayNote(weId: string, text: string | null) {
    const ex = workoutRef.current.exercises.find((x) => x.id === weId);
    if (!ex || (ex.note ?? null) === text) return;
    const before = ex.note;
    patchExercise(weId, (e) => ({ ...e, note: text ?? undefined }));
    const saved = await enqueue(() =>
      attempt(() => repos.workouts.updateWorkoutExercise(weId, { note: text })),
    );
    if (!saved) patchExercise(weId, (e) => ({ ...e, note: before }));
  }

  function closeNote() {
    setNoteFor(null);
    // A rest that ended while writing is over: do not bring its bar back just to dismiss it.
    setRest((r) => (r && r.endsAt <= Date.now() ? null : r));
  }

  const restActive = rest !== null;
  const panelFocus = openGroupId !== undefined ? `${focusSetId}:${rest?.id ?? 0}` : null;

  // The ONE keyboard strategy of Entrenando (SetRow, TimeSetRow, GroupTable panel): the list gets
  // bottom space for keyboard + our bar + rest bar, and the focused field is scrolled above the
  // bar on every focus change. `automaticallyAdjustKeyboardInsets` is off: it only clears the
  // keyboard (not our bar) and would add its own inset on top of this one.
  const keyboardHeight = useKeyboardHeight();
  const keyboardOpen =
    (Platform.OS === 'ios' || DEV_KEYBOARD_HEIGHT !== null) && keyboardHeight > 0;
  const focusedBar = useSyncExternalStore(timeBar.subscribe, timeBar.get);
  const focusActive = keyboardOpen && focusedBar !== null;
  useEffect(() => {
    if (!focusActive) return;
    // A first pass once the keyboard/layout settle, a second after a fold/unfold animation
    // ("Siguiente" into the next exercise).
    const ids = [120, SCROLL_DELAY_MS + 60].map((ms) =>
      setTimeout(() => {
        measureFocusedField(scrollRef.current, (m) => {
          const target = fieldScrollTarget({
            ...m,
            windowHeight: Dimensions.get('window').height,
            keyboardHeight,
            scrollY: scrollPos.current.y,
          });
          if (target !== null) scrollRef.current?.scrollTo({ y: target, animated: true });
        });
      }, ms),
    );
    return () => ids.forEach(clearTimeout);
  }, [focusActive, focusedBar, keyboardHeight]);

  useEffect(() => {
    // The keyboard flow above owns the scroll while a field is being edited.
    if (panelFocus === null || keyboardOpen) return;
    const id = setTimeout(() => {
      const { cardY, bottom } = panelPos.current;
      const { y, height } = scrollPos.current;
      if (height <= 0) return;
      const target = panelScrollTarget({
        panelBottom: cardY + bottom,
        scrollY: y,
        viewportHeight: height,
        clearance: restActive ? REST_BAR_CLEARANCE : 0,
      });
      if (target !== null) scrollRef.current?.scrollTo({ y: target, animated: true });
    }, 80);
    return () => clearTimeout(id);
    // `restActive`/`keyboardOpen` only matter when `panelFocus` (which carries the rest id) changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelFocus]);

  const renderedGroups = new Set<string>();
  const menuGroup = groupMenu ? groupInfo.get(groupMenu.groupId) : undefined;
  const groupMenuInfo = menuGroup
    ? {
        groupId: menuGroup.groupId,
        kind: menuGroup.kind,
        letter: menuGroup.letter,
        members: menuGroup.memberIds.map((id) => {
          const e = workout.exercises.find((x) => x.id === id);
          return {
            id,
            label: menuGroup.memberLabels[id] ?? menuGroup.letter,
            name: names[e?.exerciseId ?? ''] ?? 'Ejercicio',
          };
        }),
      }
    : null;

  return (
    <ScreenContainer edges={['top', 'left', 'right', 'bottom']}>
      <ScreenHeader
        accent
        label={
          workout.kind === 'free'
            ? 'Entrenando · Libre'
            : coach
              ? `Entrenando · De ${firstNameOf(coach.name)}`
              : routineName
                ? `Entrenando · ${routineName}`
                : 'Entrenando'
        }
        title={workout.name}
        right={
          <View style={styles.headerActions}>
            <WorkoutMenu
              workoutName={workout.name}
              completedSets={totals.doneSets}
              onAddExercise={addExercise}
              onReorder={reorderExercises}
              onDiscard={discard}
            />
            <Button
              title="Finalizar"
              // Grey while there is nothing to save (design/F1 1C); tapping it offers to discard.
              variant={totals.doneSets === 0 ? 'secondary' : 'outline'}
              size="sm"
              fullWidth={false}
              loading={finishing}
              onPress={finish}
            />
          </View>
        }
      />
      <View style={styles.strip}>
        <WorkoutStats
          elapsedSeconds={elapsed}
          doneSets={totals.doneSets}
          totalSets={totals.totalSets}
          volumeKg={totals.volumeKg}
          unit={unit}
        />
        <ProgressSegments workout={workout} focusSetId={focusSetId} />
      </View>
      <ScrollView
        ref={scrollRef}
        testID="active-scroll"
        onLayout={(e) => {
          scrollPos.current.height = e.nativeEvent.layout.height;
        }}
        onScroll={(e) => {
          scrollPos.current.y = e.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={64}
        contentContainerStyle={[
          styles.content,
          {
            paddingBottom: listBottomPadding({
              keyboardHeight: keyboardOpen ? keyboardHeight : 0,
              base: space.xxl,
              restClearance: rest ? REST_BAR_CLEARANCE : 0,
            }),
          },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={DEV_KEYBOARD_HEIGHT === null ? 'on-drag' : 'none'}
        showsVerticalScrollIndicator={false}
      >
        {workout.exercises.map((e, i) => {
          if (e.groupId !== undefined && groupInfo.has(e.groupId)) {
            if (renderedGroups.has(e.groupId)) return null;
            renderedGroups.add(e.groupId);
            return renderGroup(e.groupId, e.groupId);
          }
          return renderExercise(e, i);
        })}
        {workout.exercises.length === 0 ? (
          <EmptyWorkout onAdd={addExercise} />
        ) : (
          <AddExerciseButton onPress={addExercise} />
        )}
        {allDone ? (
          <Animated.View entering={FadeInDown.duration(320)} style={styles.allDone}>
            <Text variant="label" color="success">
              Sesión completa
            </Text>
            <Text variant="displayM" style={styles.allDoneTitle}>
              {sessionSummary(workout, unit)}
            </Text>
            <Button
              title="Finalizar y ver resumen"
              size="lg"
              onPress={finish}
              style={styles.allDoneButton}
            />
          </Animated.View>
        ) : null}
      </ScrollView>
      {restNotice.promptVisible ? (
        <RestNotificationPrompt onEnable={restNotice.enable} onDismiss={restNotice.dismissPrompt} />
      ) : null}
      {rest && !noteFor ? (
        <RestTimerBar
          endsAt={rest.endsAt}
          totalSeconds={rest.total}
          onAddTime={addRest}
          onDismiss={() => setRest(null)}
          reason={rest.reason}
          sigue={rest.sigue}
        />
      ) : null}
      {groupMenuInfo ? (
        <ActionSheet
          visible
          label={
            groupMenu?.step === 'remove'
              ? 'Sacar del grupo'
              : `${groupMenuInfo.kind === 'circuit' ? 'Circuito' : 'Superserie'} ${groupMenuInfo.letter}`
          }
          items={
            groupMenu?.step === 'remove'
              ? groupMenuInfo.members.map((m) => ({
                  label: `${m.label} · ${m.name}`,
                  icon: 'minus' as const,
                  onPress: () => void removeFromGroup(m.id),
                }))
              : [
                  ...(groupMenuInfo.members.length < MAX_GROUP_SIZE
                    ? [
                        {
                          label: 'Agregar al grupo',
                          icon: 'add' as const,
                          onPress: () =>
                            void openGroupSheet({ mode: 'add', groupId: groupMenuInfo.groupId }),
                        },
                      ]
                    : []),
                  {
                    label: 'Sacar del grupo',
                    icon: 'minus' as const,
                    onPress: () => setGroupMenu({ groupId: groupMenuInfo.groupId, step: 'remove' }),
                  },
                  {
                    label: 'Cambiar descansos',
                    icon: 'clock' as const,
                    onPress: () =>
                      void openGroupSheet({ mode: 'rests', groupId: groupMenuInfo.groupId }),
                  },
                  {
                    label: 'Desagrupar',
                    icon: 'trash' as const,
                    destructive: true,
                    onPress: () => void ungroup(groupMenuInfo.groupId),
                  },
                ]
          }
          onClose={() => setGroupMenu(null)}
        />
      ) : null}
      {menuExercise ? (
        <ExerciseMenu
          visible
          exerciseName={names[menuExercise.exerciseId] ?? 'Ejercicio'}
          skipped={menuExercise.skipped}
          canMoveUp={menuPosition > 0}
          canMoveDown={menuPosition >= 0 && menuPosition < movable.length - 1}
          onAddSet={() => void addSet(menuExercise)}
          onReplace={() => void replaceExercise(menuExercise)}
          onAccessories={
            accessories
              ? () =>
                  setAccessorySheet({
                    id: menuExercise.exerciseId,
                    name: names[menuExercise.exerciseId] ?? 'Ejercicio',
                  })
              : undefined
          }
          onMoveUp={() => moveExercise(menuExercise, -1)}
          onMoveDown={() => moveExercise(menuExercise, 1)}
          onGroupWith={
            menuExercise.groupId === undefined
              ? () => void openGroupSheet({ mode: 'new', exerciseId: menuExercise.id })
              : undefined
          }
          onToggleSkip={() => void toggleSkip(menuExercise)}
          onRemove={() => void removeExercise(menuExercise)}
          onClose={() => setMenuId(null)}
        />
      ) : null}
      {accessories && accessorySheet ? (
        <ExerciseAccessorySheet
          visible
          exerciseId={accessorySheet.id}
          exerciseName={accessorySheet.name}
          onSaved={() => accessories.reload(accessorySheet.id)}
          onClose={() => setAccessorySheet(null)}
        />
      ) : null}
      {noteFor ? (
        <NoteComposer
          visible
          kind={noteFor.kind}
          exerciseName={noteFor.name}
          value={
            noteFor.kind === 'fixed'
              ? (fixedNotes[noteFor.exerciseId] ?? '')
              : (workout.exercises.find((x) => x.id === noteFor.weId)?.note ?? '')
          }
          restEndsAt={rest?.endsAt}
          onSave={(text) =>
            noteFor.kind === 'fixed'
              ? void saveFixedNote(noteFor.exerciseId, text)
              : void saveTodayNote(noteFor.weId!, text)
          }
          onClose={closeNote}
        />
      ) : null}
      <DevKeyboard />
      <TimeKeyboardBar />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerActions: { flexDirection: 'row', gap: space.sm },
  strip: { gap: space.sm + 2, paddingBottom: space.md },
  content: { gap: space.sm },
  groupStack: { gap: space.sm },
  allDone: {
    marginTop: space.sm,
    alignItems: 'center',
    gap: space.xs + 2,
    padding: space.lg,
    paddingTop: space.xl,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.successBorder,
  },
  allDoneTitle: { textAlign: 'center' },
  allDoneButton: { marginTop: space.md },
});
