import { formatDurationLabel } from '@gym/core';
import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { StyleSheet, TextInput, View, type TextInputInstance } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { deleteAccessibility } from '../lib/deleteAccessibility';
import { haptics } from '../lib/haptics';
import { useNow } from '../lib/useNow';
import { colors, hit, inputType, radii, space, stroke } from '../theme';

import { AccessoryMark } from './AccessoryMark';
import { Icon } from './icons';
import { PressableScale } from './PressableScale';
import { Text } from './Text';
import { TimeInput } from './TimeInput';

/** ▶ + ✓ (44 each, 4 apart): also the width of the done ✓ column. */
export const TIME_ACTIONS_WIDTH = 92;
/** With a load (KG + TIEMPO) the row is tight at 360 pt: both boxes and the gaps shrink. */
export const TIME_BOX_WIDTH = 72;
export const TIME_BOX_WIDTH_LOAD = 64;
const SHAKE_DX = 6;
const SHAKE_MS = 240;
const BAR_H = 6;
/** The stopwatch redraws four times a second: it reads the clock, it never counts ticks. */
const TICK_MS = 250;

interface TimeSetRowProps {
  /** 1-based set number shown in the first column. */
  index: number;
  /** What was done last time, e.g. "0:45". */
  previousText?: string;
  /** Saved or typed time of the set (a done set, or one corrected by hand). */
  seconds?: number;
  /** Planned time of the set: shown in the cell until something else is saved, and the target. */
  plannedSeconds?: number;
  /** The exercise adds a load: the KG column shows. */
  usesLoad: boolean;
  kg: string;
  completed: boolean;
  /** `Date.now()` stamp of the running stopwatch; undefined when this set is not running. */
  startedAt?: number;
  /** The set being worked on: its ▶ is accent. */
  focused?: boolean;
  added?: boolean;
  shakeSignal?: number;
  onRemove?: () => void;
  onChangeKg: (value: string) => void;
  onBlurKg?: () => void;
  kgInputRef?: Ref<TextInputInstance>;
  onStart: () => void;
  /** "Listo": the parent reads the clock and completes the set. */
  onFinish: () => void;
  /** Tapping a done set's button takes it back to pending. */
  onUndo: () => void;
  /** A time typed by hand in the TIEMPO cell. */
  onCommitTime: (seconds: number) => void;
  /** "Siguiente" in the TimeInput bar: open the TIEMPO cell of the next pending set. */
  onNextTime?: () => void;
  /** Open the TIEMPO cell now (asked by the previous set's "Siguiente"). */
  autoEdit?: boolean;
  onEditStarted?: () => void;
  /** Accessories of the set, shown under ANTERIOR (design/S9 AccessoryMark). */
  accessoryNames?: string[];
  /** Drawn under the row, inside it (the AccessoryStrip of the set in focus). */
  footer?: ReactNode;
}

/** Elapsed whole seconds and the "target reached" flag of a running stopwatch. */
function RunningBody({
  index,
  startedAt,
  plannedSeconds,
  usesLoad,
  kg,
  shake,
  onChangeKg,
  onBlurKg,
  kgInputRef,
  onFinish,
}: Pick<
  TimeSetRowProps,
  'index' | 'plannedSeconds' | 'usesLoad' | 'kg' | 'onChangeKg' | 'onBlurKg' | 'kgInputRef'
> & {
  startedAt: number;
  shake: ReturnType<typeof useAnimatedStyle>;
  onFinish: () => void;
}) {
  const now = useNow(TICK_MS);
  const elapsed = Math.max(0, Math.floor((now - startedAt) / 1000));
  const target = plannedSeconds;
  const reached = target !== undefined && elapsed >= target;
  const fired = useRef(false);
  useEffect(() => {
    if (!reached || fired.current) return;
    fired.current = true;
    haptics.success();
  }, [reached]);
  const progress = target ? Math.min(elapsed / target, 1) : 0;
  const tint = reached ? 'success' : 'accent';

  return (
    <View style={styles.runningWrap}>
      <View style={styles.runningTop}>
        <View style={styles.index}>
          <Text variant="numM" color={tint}>
            {index}
          </Text>
        </View>
        <Text variant="label" color={reached ? 'success' : 'textSecondary'} style={styles.flex}>
          {reached
            ? 'Objetivo cumplido'
            : target
              ? `En serie · objetivo ${formatDurationLabel(target)}`
              : ' '}
        </Text>
        {usesLoad ? (
          <Animated.View style={shake}>
            <TextInput
              ref={kgInputRef}
              style={[styles.input, styles.inputActive]}
              value={kg}
              onChangeText={onChangeKg}
              onBlur={onBlurKg}
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor={colors.textDisabled}
              selectionColor={colors.accent}
              selectTextOnFocus
              accessibilityLabel={`Kg, serie ${index}`}
            />
          </Animated.View>
        ) : null}
      </View>
      <View style={styles.runningMain}>
        <Text
          variant="numStopwatch"
          color={reached ? 'success' : 'textPrimary'}
          accessibilityLabel={`Cronómetro, ${formatDurationLabel(elapsed)}`}
          style={styles.flex}
        >
          {formatDurationLabel(elapsed)}
        </Text>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`Listo, serie ${index}`}
          onPress={onFinish}
          style={styles.done}
        >
          <Icon name="stop" size={12} color="onAccent" />
          <Text variant="buttonS" color="onAccent">
            Listo
          </Text>
        </PressableScale>
      </View>
      {target ? (
        <View
          style={styles.barTrack}
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: target, now: Math.min(elapsed, target) }}
        >
          <View
            style={[styles.barFill, { width: `${progress * 100}%`, backgroundColor: colors[tint] }]}
          />
        </View>
      ) : null}
    </View>
  );
}

/**
 * `# | Anterior | (Kg) | Tiempo | ▶` row of a timed exercise (design/S7 §2, G2 variant A): pending,
 * ready, running (grows, counts up in 44 pt with a bar to the target and "Listo") and done.
 */
export function TimeSetRow({
  index,
  previousText,
  seconds,
  plannedSeconds,
  usesLoad,
  kg,
  completed,
  startedAt,
  focused = false,
  added = false,
  shakeSignal = 0,
  onRemove,
  onChangeKg,
  onBlurKg,
  kgInputRef,
  onStart,
  onFinish,
  onUndo,
  onCommitTime,
  onNextTime,
  autoEdit = false,
  onEditStarted,
  accessoryNames = [],
  footer,
}: TimeSetRowProps) {
  const reduced = useReducedMotion();
  const [editing, setEditing] = useState(false);
  const [kgFocus, setKgFocus] = useState(false);
  const running = startedAt !== undefined && !completed;
  // "Siguiente" of the previous set asks this one to open its TIEMPO cell (once per request).
  const [prevAutoEdit, setPrevAutoEdit] = useState(false);
  if (autoEdit !== prevAutoEdit) {
    setPrevAutoEdit(autoEdit);
    if (autoEdit) setEditing(true);
  }
  useEffect(() => {
    if (autoEdit) onEditStarted?.();
  }, [autoEdit, onEditStarted]);

  const shake = useSharedValue(0);
  const firstShake = useRef(shakeSignal);
  useEffect(() => {
    if (shakeSignal === firstShake.current) return;
    firstShake.current = shakeSignal;
    if (reduced) return;
    shake.value = 0;
    const oneShake = () => [
      withTiming(SHAKE_DX, { duration: SHAKE_MS / 4 }),
      withTiming(-SHAKE_DX, { duration: SHAKE_MS / 2 }),
      withTiming(0, { duration: SHAKE_MS / 4 }),
    ];
    shake.value = withSequence(...oneShake(), ...oneShake());
  }, [shakeSignal, reduced, shake]);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));

  const shown = seconds ?? plannedSeconds;
  /** ✓ without the stopwatch: the set is done with the planned time (typed by hand if there is none). */
  function checkNow() {
    if (shown === undefined) setEditing(true);
    else onCommitTime(shown);
  }
  const showAdded = added && !completed;

  if (running) {
    return (
      <View style={[styles.row, styles.rowRunning]}>
        <RunningBody
          index={index}
          startedAt={startedAt}
          plannedSeconds={plannedSeconds}
          usesLoad={usesLoad}
          kg={kg}
          shake={shakeStyle}
          onChangeKg={onChangeKg}
          onBlurKg={onBlurKg}
          kgInputRef={kgInputRef}
          onFinish={onFinish}
        />
        {footer}
      </View>
    );
  }

  return (
    <View
      style={[
        styles.row,
        completed ? styles.rowDone : focused ? styles.rowFocus : null,
        footer ? styles.rowWithFooter : null,
      ]}
    >
      <View
        style={[
          styles.rowFlat,
          usesLoad && styles.rowFlatLoad,
          { minHeight: focused && !completed ? hit.rowFocus : hit.row },
        ]}
      >
        <View
          accessible
          accessibilityLabel={`Serie ${index}${showAdded ? ', agregada' : ''}`}
          style={styles.index}
          {...(onRemove ? deleteAccessibility('Quitar serie', onRemove) : {})}
        >
          <Text variant="numM" color={completed ? 'success' : focused ? 'accent' : 'textTertiary'}>
            {index}
          </Text>
        </View>
        <View style={styles.previousColumn}>
          <View style={styles.previousWrap}>
            <Text
              variant="numS"
              color={focused && !completed ? 'textSecondary' : 'textTertiary'}
              numberOfLines={1}
            >
              {previousText ?? '—'}
            </Text>
            {showAdded ? (
              <Text variant="tagSmall" color="textTertiary" numberOfLines={1}>
                Agregada
              </Text>
            ) : null}
          </View>
          {accessoryNames.length > 0 ? (
            // The mark may use the gap too: it runs up to the KG box, never over it.
            <View style={styles.markLane}>
              <AccessoryMark names={accessoryNames} />
            </View>
          ) : null}
        </View>
        {usesLoad ? (
          <Animated.View style={shakeStyle}>
            <TextInput
              ref={kgInputRef}
              style={[
                styles.input,
                usesLoad && styles.inputLoad,
                completed ? null : kgFocus ? styles.inputFocused : styles.inputPending,
              ]}
              value={kg}
              onChangeText={onChangeKg}
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor={colors.textDisabled}
              selectionColor={colors.accent}
              selectTextOnFocus
              accessibilityLabel={`Kg, serie ${index}`}
              onFocus={() => setKgFocus(true)}
              onBlur={() => {
                setKgFocus(false);
                onBlurKg?.();
              }}
            />
          </Animated.View>
        ) : null}
        {editing ? (
          <TimeInput
            previousSeconds={shown}
            accessibilityLabel={`Tiempo, serie ${index}`}
            onCancel={() => setEditing(false)}
            onNext={onNextTime}
            onCommit={(s) => {
              setEditing(false);
              onCommitTime(s);
            }}
          />
        ) : (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={`Tiempo, serie ${index}${shown === undefined ? '' : `, ${formatDurationLabel(shown)}`}`}
            accessibilityHint="Tocá para escribir el tiempo"
            onPress={() => setEditing(true)}
            scaleTo={1}
            style={[
              styles.input,
              usesLoad && styles.inputLoad,
              styles.timeCell,
              !completed && styles.inputPending,
            ]}
          >
            <Text
              variant="numM"
              color={completed || seconds !== undefined ? 'textPrimary' : 'textDisabled'}
            >
              {shown === undefined ? '0:00' : formatDurationLabel(shown)}
            </Text>
          </PressableScale>
        )}
        <View style={styles.actions}>
          {completed ? (
            <PressableScale
              accessibilityRole="checkbox"
              accessibilityLabel={`Serie ${index} completada`}
              accessibilityState={{ checked: true }}
              onPress={onUndo}
              scaleTo={1}
              style={[styles.play, styles.playDone]}
            >
              <Icon name="check" size={22} color="onAccent" strokeWidth={3.2} />
            </PressableScale>
          ) : (
            <>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={`Empezar serie ${index}`}
                onPress={onStart}
                scaleTo={1}
                style={[styles.play, styles.playSmall, focused && styles.playFocus]}
              >
                <Icon name="play" size={20} color={focused ? 'accent' : 'textDisabled'} />
              </PressableScale>
              <PressableScale
                accessibilityRole="checkbox"
                accessibilityLabel={`Completar serie ${index}`}
                accessibilityHint="Con el tiempo planificado"
                accessibilityState={{ checked: false }}
                onPress={checkNow}
                scaleTo={1}
                style={[styles.play, styles.playSmall, focused && styles.playFocus]}
              >
                <Icon name="check" size={22} color={focused ? 'accent' : 'textDisabled'} />
              </PressableScale>
            </>
          )}
        </View>
      </View>
      {footer}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: {
    borderRadius: radii.md,
    borderWidth: stroke.regular,
    borderColor: colors.transparent,
    backgroundColor: colors.surface,
  },
  rowFlat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.sm,
  },
  rowFlatLoad: { gap: space.xs },
  rowFocus: { backgroundColor: colors.surfaceRaised, borderColor: colors.accent },
  rowWithFooter: { paddingBottom: space.sm },
  rowDone: { backgroundColor: colors.successRow },
  rowRunning: {
    backgroundColor: colors.surfaceRaised,
    borderColor: colors.accent,
    padding: space.sm,
  },
  runningWrap: { gap: space.sm },
  runningTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  runningMain: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  index: { width: 24, alignItems: 'center' },
  previousColumn: { flex: 1, minWidth: 0, gap: 2 },
  markLane: { marginRight: -space.sm },
  previousWrap: { flexDirection: 'row', alignItems: 'center', gap: space.sm - 2 },
  input: {
    ...inputType.numMInput,
    width: TIME_BOX_WIDTH,
    height: 42,
    padding: 0,
    textAlign: 'center',
    color: colors.textPrimary,
    borderRadius: radii.sm,
  },
  inputLoad: { width: TIME_BOX_WIDTH_LOAD },
  timeCell: { alignItems: 'center', justifyContent: 'center' },
  inputPending: { borderWidth: stroke.hairline, borderColor: colors.border },
  inputActive: {
    backgroundColor: colors.background,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
  },
  inputFocused: { borderWidth: stroke.thick, borderColor: colors.accent },
  play: {
    width: 56,
    height: hit.min,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    borderWidth: stroke.regular,
    borderColor: colors.borderStrong,
  },
  /** ▶ + ✓ (or the done ✓ alone, at the right): the same width pending and done, so no column moves. */
  actions: {
    width: TIME_ACTIONS_WIDTH,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: space.xs,
  },
  playSmall: { width: 44 },
  playFocus: { borderColor: colors.accent, backgroundColor: colors.accentFaint },
  playDone: { backgroundColor: colors.success, borderColor: colors.success },
  done: {
    flexDirection: 'row',
    gap: space.sm,
    minWidth: 104,
    height: hit.min,
    paddingHorizontal: space.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    backgroundColor: colors.accent,
  },
  barTrack: {
    height: BAR_H,
    borderRadius: radii.pill,
    backgroundColor: colors.border,
    overflow: 'hidden',
  },
  barFill: { height: BAR_H, borderRadius: radii.pill },
});
