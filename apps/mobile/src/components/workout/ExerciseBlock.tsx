import {
  DEFAULT_SET_DURATION_SECONDS,
  formatDurationLabel,
  plannedRepsForSet,
  summarizePlannedSets,
  type PreviousPerformance,
  type WeightUnit,
  type WorkoutExerciseDetail,
} from '@gym/core';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View, type TextInputInstance } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  LinearTransition,
  useReducedMotion,
} from 'react-native-reanimated';

import { accessoryNames } from '../../lib/accessoryNames';
import { formatClock } from '../../lib/format';
import { formatSet } from '../../lib/formatSet';
import { bestCompletedSet, bestCompletedTimeSet } from '../../lib/workoutStats';
import { colors, hit, motion, radii, space, stroke } from '../../theme';
import { useHint } from '../../data/useHint';
import type { WorkoutAccessories } from '../../data/useWorkoutAccessories';
import { AccessoryStrip } from '../accessories/AccessoryStrip';
import { Icon } from '../icons';
import { InfoTag } from '../InfoTag';
import { PinnedNote } from '../PinnedNote';
import { SetRow } from '../SetRow';
import { SwipeHint } from '../SwipeHint';
import { SwipeToDelete } from '../SwipeToDelete';
import { TIME_ACTIONS_WIDTH, TIME_BOX_WIDTH, TIME_BOX_WIDTH_LOAD, TimeSetRow } from '../TimeSetRow';
import { Text } from '../Text';
import { AddSetButton } from './AddSetButton';
import { CardFooter } from './CardFooter';
import { LastTimeNote } from './LastTimeNote';

const LONG_PRESS_MS = 400;
const LOCKED_OPACITY = 0.6;
/** Wait before the one-time swipe tease (design/S9 SwipeTease). */
const TEASE_DELAY_MS = 1200;

export interface SetInput {
  kg: string;
  reps: string;
}

/** How an exercise is drawn: the open card, a green finished row, or a pending/skipped row. */
export type ExerciseMode = 'expanded' | 'done' | 'next' | 'later' | 'skipped';

interface ExerciseBlockProps {
  exercise: WorkoutExerciseDetail;
  name: string;
  /** Added during a routine workout: shows the gray AGREGADO tag (design/S6 §2). */
  added?: boolean;
  /** 0-based position and total, for "EJERCICIO i DE n". */
  position: number;
  count: number;
  mode: ExerciseMode;
  /** «Lucía: 3 × 5 · 100 kg»: what the coach planned, instead of the plan pill (S12 P7). */
  coachLine?: string;
  previous: PreviousPerformance | null | undefined;
  unit: WeightUnit;
  inputs: Record<string, SetInput>;
  /** Completed sets whose e1RM beats the historical best (gold PR badge). */
  prSets: Set<string>;
  /** The fixed note (Exercise.notes), shown in the open card as the PinnedNote. */
  pinnedNote?: string;
  /** Tap on the PinnedNote: opens the NoteComposer. */
  onEditNote?: () => void;
  /** Today's note of this exercise in this workout (WorkoutExercise.note). */
  todayNote?: string;
  /** "Nota de hoy" (card footer) and the note line of a done row: opens the NoteComposer. */
  onEditTodayNote?: () => void;
  /** Present for a "time" exercise: its sets use the TimeSetRow; `usesLoad` shows the KG column. */
  timed?: { usesLoad: boolean };
  /** The set whose stopwatch is running (any exercise): the others of this exercise are locked. */
  running?: { setId: string; startedAt: number } | null;
  onStartSet?: (setId: string) => void;
  /** "Listo" on the running set. */
  onFinishSet?: (setId: string) => void;
  /** A time typed in the TIEMPO cell (a pending set completes with it). */
  onCommitTime?: (setId: string, seconds: number) => void;
  /** The set whose TIEMPO cell should open now ("Siguiente" of the time keyboard bar). */
  timeEditSetId?: string | null;
  onNextTime?: (setId: string) => void;
  onTimeEditStarted?: () => void;
  /** Shake request for a set's reps field: `n` increments on every request. */
  shake: { setId: string; n: number; field: 'kg' | 'reps' } | null;
  /** The set being worked on (first pending one) when the card is open. */
  focusSetId: string | null;
  onToggleExpand: () => void;
  /** The ⋯ of the open card; also a long press (400 ms) on the other rows. */
  onOpenMenu: () => void;
  onAddSet: () => void;
  onRemoveSet: (setId: string) => void;
  onChangeKg: (setId: string, text: string) => void;
  onChangeReps: (setId: string, text: string) => void;
  onBlurSet: (setId: string) => void;
  onToggleComplete: (setId: string) => void;
  /** Registers/unregisters a TextInput under a key like `${setId}:kg`. */
  registerRef: (key: string, el: TextInputInstance | null) => void;
  focusKey: (key: string) => void;
  /** Reports the block's y offset inside the scroll content (to scroll the next one into view). */
  onBlockLayout: (y: number) => void;
  /** Accessories (design/S9); undefined while "Accesorios por serie" is off. */
  accessories?: WorkoutAccessories;
}

function previousText(
  prev: PreviousPerformance | null | undefined,
  setIndex: number,
  unit: WeightUnit,
  timed = false,
) {
  const s = prev?.sets.find((p) => p.setIndex === setIndex);
  if (timed) return s?.durationSeconds === undefined ? undefined : formatSet(s, unit);
  if (!s || (s.weightKg === undefined && s.reps === undefined)) return undefined;
  return formatSet(s, unit);
}

export function ExerciseBlock({
  exercise,
  name,
  added = false,
  position,
  count,
  mode,
  coachLine,
  previous,
  unit,
  inputs,
  prSets,
  pinnedNote,
  onEditNote,
  todayNote,
  onEditTodayNote,
  timed,
  running = null,
  onStartSet,
  onFinishSet,
  onCommitTime,
  timeEditSetId,
  onNextTime,
  onTimeEditStarted,
  shake,
  focusSetId,
  onToggleExpand,
  onOpenMenu,
  onAddSet,
  onRemoveSet,
  onChangeKg,
  onChangeReps,
  onBlurSet,
  onToggleComplete,
  registerRef,
  focusKey,
  onBlockLayout,
  accessories,
}: ExerciseBlockProps) {
  const reduced = useReducedMotion();
  const setHint = useHint('swipeSet');
  const teaseHint = useHint('swipeTease');
  const [teaseSetId, setTeaseSetId] = useState<string | null>(null);
  const sets = exercise.sets;
  const done = sets.filter((s) => s.completed).length;
  const setReps = exercise.plannedSetReps;
  // plannedReps is already a summary in contracts v2; derive the label from the per-set snapshot.
  const durations = exercise.plannedSetDurations ?? [];
  const planned = timed
    ? durations.length === 0
      ? `${exercise.plannedSets} × ${formatDurationLabel(DEFAULT_SET_DURATION_SECONDS)}`
      : summarizePlannedSets({
          repsMode: durations.every((d) => d === durations[0]) ? 'same' : 'perSet',
          plannedSets: durations.map((durationSeconds) => ({ reps: '', durationSeconds })),
        })
    : setReps.length === 0
      ? `${exercise.plannedSets} × ${exercise.plannedReps}`
      : summarizePlannedSets({
          repsMode: setReps.every((r) => r === setReps[0]) ? 'same' : 'perSet',
          plannedSets: setReps.map((reps) => ({ reps })),
        });
  // While a set of this exercise runs, its other sets are dimmed and cannot be touched.
  const lockedByRun =
    timed !== undefined && running !== null && sets.some((s) => s.id === running.setId);

  const layout = reduced
    ? undefined
    : LinearTransition.duration(motion.slow).easing(motion.easeOut);
  const enter = reduced ? FadeIn.duration(motion.reduced) : FadeInDown.duration(motion.slow);
  const exit = FadeOut.duration(reduced ? motion.reduced : motion.fast);
  /** Long press on a collapsed row opens the exercise menu (design/S6 ExerciseMenu). */
  const longPress = { onLongPress: onOpenMenu, delayLongPress: LONG_PRESS_MS };

  // Once, 1.2 s after the first entry: the first pending set peeks at "Quitar". With Reduce Motion
  // nothing moves, and the tease still counts as seen (only the hint text stays).
  const teaseReady = mode === 'expanded' && focusSetId !== null && teaseHint.visible;
  const dismissTease = teaseHint.dismiss;
  useEffect(() => {
    if (!teaseReady) return;
    const timer = setTimeout(() => {
      dismissTease();
      if (!reduced) setTeaseSetId(focusSetId);
    }, TEASE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [teaseReady, dismissTease, reduced, focusSetId]);

  let content;
  if (mode === 'done') {
    const best = timed ? undefined : bestCompletedSet(exercise);
    const bestTime = timed ? bestCompletedTimeSet(exercise) : undefined;
    content = (
      <Animated.View key="done" entering={enter} exiting={exit}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${name}, completado, ${done} de ${sets.length} series`}
          accessibilityHint="Tocá para abrir y editar, mantené apretado para ver opciones"
          onPress={onToggleExpand}
          {...longPress}
          style={styles.doneRow}
        >
          <View style={styles.doneDisc}>
            <Icon name="check" size={16} color="onAccent" strokeWidth={3.2} />
          </View>
          <Text variant="displayS" color="success" numberOfLines={1} style={styles.doneName}>
            {name}
          </Text>
          <Text variant="caption" numberOfLines={1} style={styles.noShrink}>
            {done}/{sets.length}
            {(best && best.weightKg !== undefined) || bestTime ? ' · mejor ' : ''}
          </Text>
          {bestTime?.durationSeconds !== undefined ? (
            <Text variant="numS" color="textPrimary" style={styles.bestText}>
              {formatSet(bestTime, unit)}
            </Text>
          ) : null}
          {best && best.weightKg !== undefined ? (
            <Text variant="numS" color="textPrimary" style={styles.bestText}>
              {formatSet(best, unit)}
            </Text>
          ) : null}
        </Pressable>
        {todayNote?.trim() && onEditTodayNote ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Nota de hoy: ${todayNote.trim()}`}
            onPress={onEditTodayNote}
            style={styles.doneNote}
          >
            <Icon name="note" size={14} color="textSecondary" />
            <Text
              variant="bodyS"
              numberOfLines={1}
              ellipsizeMode="tail"
              style={styles.doneNoteText}
            >
              {todayNote.trim()}
            </Text>
          </Pressable>
        ) : null}
      </Animated.View>
    );
  } else if (mode === 'expanded') {
    const restLabel =
      exercise.restSeconds === undefined
        ? undefined
        : exercise.restSeconds === 0
          ? 'Sin descanso'
          : `Descanso ${formatClock(exercise.restSeconds)}`;
    const caption = restLabel;
    content = (
      <Animated.View key="open" entering={enter} exiting={exit}>
        <View style={styles.cardHeader}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${name}, ${done} de ${sets.length} series`}
            accessibilityHint="Tocá para contraer"
            accessibilityState={{ expanded: true }}
            onPress={onToggleExpand}
            style={styles.cardTitle}
          >
            <View style={styles.labelRow}>
              <Text variant="label" color="accent">
                Ejercicio {position + 1} de {count}
              </Text>
              {added ? <InfoTag label="Agregado" /> : null}
            </View>
            <Text variant="displayM" numberOfLines={2}>
              {name}
            </Text>
            {coachLine ? (
              <Text variant="caption" color="textBody" testID="plan-text">
                {coachLine}
              </Text>
            ) : null}
          </Pressable>
          {coachLine ? null : (
            <View style={styles.pill}>
              <Text variant="displayS" testID="plan-text">
                {planned}
              </Text>
            </View>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Menú de ${name}`}
            onPress={onOpenMenu}
            style={styles.menuBtn}
          >
            <Icon name="more" size={22} color="textSecondary" />
          </Pressable>
        </View>
        {caption ? (
          <Text variant="caption" style={styles.caption}>
            {caption}
          </Text>
        ) : null}
        {onEditNote ? (
          <View style={styles.pinned}>
            <PinnedNote note={pinnedNote} name={name} onPress={onEditNote} />
          </View>
        ) : caption ? null : (
          <View style={styles.captionGap} />
        )}
        {previous?.note ? <LastTimeNote note={previous.note} /> : null}
        <View style={[styles.colHeader, timed?.usesLoad && styles.colHeaderLoad]}>
          <Text variant="label" color="textTertiary" style={styles.colIndex}>
            #
          </Text>
          <Text variant="label" color="textTertiary" style={styles.colPrev}>
            Anterior
          </Text>
          {!timed || timed.usesLoad ? (
            <Text
              variant="label"
              color="textTertiary"
              style={[styles.colKg, timed && styles.colTimeBoxLoad]}
            >
              {unit === 'kg' ? 'Kg' : 'Lb'}
            </Text>
          ) : null}
          <Text
            variant="label"
            color="textTertiary"
            style={[
              timed ? styles.colKg : styles.colReps,
              timed?.usesLoad && styles.colTimeBoxLoad,
            ]}
          >
            {timed ? 'Tiempo' : 'Reps'}
          </Text>
          <Text
            variant="label"
            color="textTertiary"
            style={timed ? styles.colPlay : styles.colCheck}
          >
            OK
          </Text>
        </View>
        <View style={styles.sets}>
          {sets.map((s, i) => {
            const input = inputs[s.id] ?? { kg: '', reps: '' };
            const next = sets[i + 1];
            const before = sets[i - 1];
            const isAdded = s.source === 'added';
            const chips = accessories?.chips[exercise.exerciseId] ?? [];
            // The set in focus gets the chips; the others show what they use.
            const strip =
              accessories && s.id === focusSetId && !s.completed && chips.length > 0 ? (
                <AccessoryStrip
                  chips={chips}
                  selected={s.accessoryIds ?? []}
                  onToggle={(id, on) => accessories.onToggle(s.id, id, on)}
                />
              ) : undefined;
            const mark =
              accessories && !strip ? accessoryNames(s.accessoryIds, accessories.names) : [];
            // An added set has no plan of its own: it shows the reps of the set before it.
            const lastReps = before
              ? inputs[before.id]?.reps || (before.reps === undefined ? '' : String(before.reps))
              : '';
            return (
              <Animated.View
                key={s.id}
                layout={layout}
                entering={isAdded ? enter : undefined}
                exiting={exit}
              >
                <View
                  pointerEvents={lockedByRun && running?.setId !== s.id ? 'none' : 'auto'}
                  style={lockedByRun && running?.setId !== s.id ? styles.locked : undefined}
                >
                  <SwipeToDelete
                    testID={`swipe-set-${s.id}`}
                    actionLabel="Quitar"
                    radius={radii.md}
                    onSwipe={setHint.dismiss}
                    tease={teaseSetId === s.id}
                    onDelete={() => onRemoveSet(s.id)}
                  >
                    {timed ? (
                      <TimeSetRow
                        index={i + 1}
                        previousText={previousText(previous, s.setIndex, unit, true)}
                        seconds={s.durationSeconds}
                        plannedSeconds={durations[i] ?? durations[durations.length - 1]}
                        usesLoad={timed.usesLoad}
                        kg={input.kg}
                        completed={s.completed}
                        startedAt={running?.setId === s.id ? running.startedAt : undefined}
                        focused={s.id === focusSetId}
                        added={isAdded}
                        shakeSignal={shake?.setId === s.id ? shake.n : 0}
                        onRemove={() => onRemoveSet(s.id)}
                        onChangeKg={(t) => onChangeKg(s.id, t)}
                        onBlurKg={() => onBlurSet(s.id)}
                        kgInputRef={(el) => registerRef(`${s.id}:kg`, el)}
                        onStart={() => onStartSet?.(s.id)}
                        onFinish={() => onFinishSet?.(s.id)}
                        onUndo={() => onToggleComplete(s.id)}
                        onCommitTime={(sec) => onCommitTime?.(s.id, sec)}
                        onNextTime={() => onNextTime?.(s.id)}
                        autoEdit={timeEditSetId === s.id}
                        onEditStarted={onTimeEditStarted}
                        accessoryNames={mark}
                        footer={strip}
                      />
                    ) : (
                      <SetRow
                        index={i + 1}
                        previousText={previousText(previous, s.setIndex, unit)}
                        kg={input.kg}
                        reps={input.reps}
                        repsPlaceholder={
                          (isAdded && lastReps) ||
                          plannedRepsForSet(exercise.plannedSetReps, i) ||
                          exercise.plannedReps
                        }
                        shakeSignal={shake?.setId === s.id ? shake.n : 0}
                        shakeField={shake?.setId === s.id ? shake.field : undefined}
                        completed={s.completed}
                        focused={s.id === focusSetId}
                        pr={prSets.has(s.id)}
                        added={isAdded}
                        onRemove={() => onRemoveSet(s.id)}
                        onChangeKg={(t) => onChangeKg(s.id, t)}
                        onChangeReps={(t) => onChangeReps(s.id, t)}
                        onBlurKg={() => onBlurSet(s.id)}
                        onBlurReps={() => onBlurSet(s.id)}
                        onToggleComplete={() => onToggleComplete(s.id)}
                        kgInputRef={(el) => registerRef(`${s.id}:kg`, el)}
                        repsInputRef={(el) => registerRef(`${s.id}:reps`, el)}
                        onSubmitKg={() => focusKey(`${s.id}:reps`)}
                        onSubmitReps={next ? () => focusKey(`${next.id}:kg`) : undefined}
                        accessoryNames={mark}
                        footer={strip}
                      />
                    )}
                  </SwipeToDelete>
                </View>
              </Animated.View>
            );
          })}
        </View>
        {setHint.visible ? (
          <SwipeHint
            text="Deslizá una serie a la izquierda para quitarla"
            onDismiss={setHint.dismiss}
          />
        ) : null}
        {onEditTodayNote ? (
          <CardFooter onAddSet={onAddSet} note={todayNote} onEditNote={onEditTodayNote} />
        ) : (
          <AddSetButton onPress={onAddSet} />
        )}
      </Animated.View>
    );
  } else if (mode === 'next') {
    content = (
      <Animated.View key="next" entering={enter} exiting={exit}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Siguiente: ${name}, ${planned}`}
          accessibilityHint="Tocá para abrir, mantené apretado para ver opciones"
          onPress={onToggleExpand}
          {...longPress}
          style={styles.nextRow}
        >
          <View style={styles.flex}>
            <View style={styles.labelRow}>
              <Text variant="label">Siguiente</Text>
              {added ? <InfoTag label="Agregado" /> : null}
            </View>
            <Text variant="displayS" numberOfLines={1}>
              {name}
            </Text>
          </View>
          <Text variant="numMd" color="textSecondary" testID="plan-text">
            {planned}
          </Text>
        </Pressable>
      </Animated.View>
    );
  } else if (mode === 'skipped') {
    content = (
      <Animated.View key="skipped" entering={enter} exiting={exit} style={styles.skipRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${name}, saltado`}
          accessibilityHint="Tocá para ver opciones"
          onPress={onOpenMenu}
          style={styles.skipMain}
        >
          <Text variant="displayS" color="textTertiary" numberOfLines={1} style={styles.flex}>
            {name}
          </Text>
          <Text variant="caption" color="textTertiary">
            Saltado
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Menú de ${name}`}
          onPress={onOpenMenu}
          style={styles.menuBtn}
        >
          <Icon name="more" size={22} color="textTertiary" />
        </Pressable>
      </Animated.View>
    );
  } else {
    content = (
      <Animated.View key="later" entering={enter} exiting={exit}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${name}, ${planned}`}
          accessibilityHint="Tocá para abrir, mantené apretado para ver opciones"
          onPress={onToggleExpand}
          {...longPress}
          style={styles.laterRow}
        >
          <View style={[styles.flex, styles.labelRow]}>
            <Text variant="displayS" color="textTertiary" numberOfLines={1} style={styles.shrink}>
              {name}
            </Text>
            {added ? <InfoTag label="Agregado" /> : null}
          </View>
          <Text variant="numMd" color="textTertiary" testID="plan-text">
            {planned}
          </Text>
        </Pressable>
      </Animated.View>
    );
  }

  return (
    <Animated.View
      layout={layout}
      onLayout={(e) => onBlockLayout(e.nativeEvent.layout.y)}
      style={[
        styles.base,
        mode === 'expanded' && styles.cardOpen,
        mode === 'done' && styles.cardDone,
        mode === 'next' && styles.cardNext,
        (mode === 'later' || mode === 'skipped') && styles.cardLater,
      ]}
    >
      {content}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 2 },
  shrink: { flexShrink: 1 },
  base: { overflow: 'hidden', borderWidth: stroke.hairline },
  cardOpen: {
    paddingTop: space.md + 2,
    paddingBottom: space.sm + 2,
    paddingHorizontal: space.sm,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
    borderColor: colors.accentBorder,
  },
  cardDone: {
    borderRadius: radii.lg,
    backgroundColor: colors.successFaint,
    borderColor: colors.successBorder,
  },
  cardNext: {
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderColor: colors.border,
  },
  cardLater: { borderRadius: radii.lg, borderColor: colors.divider },
  flex: { flex: 1 },
  doneNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm - 2,
    paddingHorizontal: space.md + 2,
    paddingBottom: space.md - 2,
  },
  doneNoteText: { flex: 1, minWidth: 0, fontStyle: 'italic' },
  doneRow: {
    minHeight: hit.cta,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md + 2,
  },
  doneDisc: {
    width: 28,
    height: 28,
    borderRadius: radii.pill,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bestText: { marginLeft: -space.sm + 2, flexShrink: 0 },
  doneName: { flex: 1, minWidth: 96 },
  noShrink: { flexShrink: 0 },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
    paddingLeft: space.sm - 2,
  },
  cardTitle: { flex: 1, gap: 2, minHeight: hit.min },
  pill: {
    paddingHorizontal: space.sm + 2,
    paddingVertical: 3,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceRaised,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
  },
  menuBtn: {
    width: hit.min,
    height: hit.min,
    marginTop: -space.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  caption: { paddingHorizontal: space.sm - 2, paddingBottom: space.md },
  pinned: { paddingHorizontal: space.sm - 2, paddingTop: space.xs, paddingBottom: space.sm },
  captionGap: { height: space.md },
  colHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.sm,
    paddingBottom: space.xs + 2,
  },
  colHeaderLoad: { gap: space.xs },
  colIndex: { width: 24, textAlign: 'center' },
  colPrev: { flex: 1 },
  colKg: { width: TIME_BOX_WIDTH, textAlign: 'center' },
  colTimeBoxLoad: { width: TIME_BOX_WIDTH_LOAD },
  colReps: { width: 60, textAlign: 'center' },
  colCheck: { width: hit.min, textAlign: 'center' },
  /** «OK» over the ✓ (the right button of the ▶ ✓ pair). */
  colPlay: { width: hit.min, marginLeft: TIME_ACTIONS_WIDTH - hit.min, textAlign: 'center' },
  locked: { opacity: LOCKED_OPACITY },
  sets: { gap: space.xs },
  nextRow: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md + 2,
  },
  laterRow: {
    minHeight: hit.cta,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md + 2,
  },
  skipRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: space.md + 2 },
  skipMain: {
    flex: 1,
    minHeight: hit.cta,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
});
