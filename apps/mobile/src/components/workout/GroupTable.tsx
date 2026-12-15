import {
  DEFAULT_SET_DURATION_SECONDS,
  plannedRepsForSet,
  type ExecutionStep,
  type GroupKind,
  type PreviousPerformance,
  type WeightUnit,
  type WorkoutExerciseDetail,
  type WorkoutSet,
} from '@gym/core';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type ScrollViewInstance,
  type TextInputInstance,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { formatClock } from '../../lib/format';
import { haptics } from '../../lib/haptics';
import { PinnedNote } from '../PinnedNote';
import { repsNeedsSmallType } from '../../lib/repsFit';
import { useKeyboardBar } from '../../lib/useKeyboardBar';
import {
  GRID_GAP,
  MIN_COL,
  NAME_COL,
  GRID_PAD,
  groupGridLayout,
  roundsViewport,
  scrollOffsetForRound,
} from '../../lib/groupGrid';
import {
  bestText,
  doneCell,
  doneSetValues,
  groupShortName,
  previousCell,
  previousSetValues,
} from '../../lib/groupFlow';
import { setParts } from '../../lib/formatSet';
import { colors, fonts, hit, inputType, radii, space, stroke } from '../../theme';
import { Icon } from '../icons';
import { PressableScale } from '../PressableScale';
import { Text } from '../Text';
import { TimeSetRow } from '../TimeSetRow';
import type { WorkoutAccessories } from '../../data/useWorkoutAccessories';
import { AccessoryStrip } from '../accessories/AccessoryStrip';
import type { SetInput } from './ExerciseBlock';

const CELL = 44;
const GAP = GRID_GAP;
const INPUT_H = 56;
const SHAKE_DX = 6;
const SHAKE_MS = 240;

/** A member of a group as the screen sees it. */
export interface GroupMember {
  exercise: WorkoutExerciseDetail;
  /** "A1", "A2"… */
  label: string;
  name: string;
  timed?: { usesLoad: boolean };
  previous: PreviousPerformance | null | undefined;
  /** The fixed note of the exercise (Exercise.notes). */
  pinnedNote?: string;
}

/** "SUPERSERIE A" / "CIRCUITO B". */
export function groupTitle(kind: GroupKind, letter: string): string {
  return `${kind === 'circuit' ? 'CIRCUITO' : 'SUPERSERIE'} ${letter}`;
}

function turns(n: number): string {
  return `${n} ${n === 1 ? 'VUELTA' : 'VUELTAS'}`;
}

/** The letter + number tag of a member (A1). */
export function GroupBadge({ label, active = false }: { label: string; active?: boolean }) {
  return (
    <View style={[styles.badge, active && styles.badgeActive]}>
      <Text variant="badge" color={active ? 'onAccent' : 'textSecondary'}>
        {label}
      </Text>
    </View>
  );
}

interface GroupTableProps {
  kind: GroupKind;
  letter: string;
  members: GroupMember[];
  /** Steps of this group in execution order (done ones included). */
  steps: ExecutionStep[];
  restBetweenExercisesSeconds: number;
  restBetweenRoundsSeconds: number;
  unit: WeightUnit;
  inputs: Record<string, SetInput>;
  running?: { setId: string; startedAt: number } | null;
  shake: { setId: string; n: number; field: 'kg' | 'reps' } | null;
  onCollapse: () => void;
  /** The ⋯ of the group: add, take out, rests, ungroup. */
  onOpenMenu: () => void;
  /** Bottom of the load panel inside this card, to keep it above the rest bar. */
  onPanelBottom?: (bottom: number) => void;
  onStartSet: (setId: string) => void;
  onFinishSet: (setId: string) => void;
  onCommitTime: (setId: string, seconds: number) => void;
  onToggleComplete: (setId: string) => void;
  onChangeKg: (setId: string, text: string) => void;
  onChangeReps: (setId: string, text: string) => void;
  onBlurSet: (setId: string) => void;
  registerRef: (key: string, el: TextInputInstance | null) => void;
  onBlockLayout: (y: number) => void;
  /** Accessories (design/S9): the chips go in the load panel; undefined while the switch is off. */
  accessories?: WorkoutAccessories;
  /** Opens the NoteComposer for the member whose note is shown in the load panel. */
  onEditNote?: (member: GroupMember) => void;
  /** Opens today's note of the member whose panel is up. */
  onEditTodayNote?: (member: GroupMember) => void;
}

type CellState = 'done' | 'current' | 'pending';

/**
 * The planilla of a group in progress (design/SS2 option c, S8 §3): one row per member, one
 * column per round, and the load panel of the step that is up (or of a done cell being corrected).
 */
export function GroupTable({
  kind,
  letter,
  members,
  steps,
  restBetweenExercisesSeconds,
  restBetweenRoundsSeconds,
  unit,
  inputs,
  running = null,
  shake,
  onCollapse,
  onOpenMenu,
  onPanelBottom,
  onStartSet,
  onFinishSet,
  onCommitTime,
  onToggleComplete,
  onChangeKg,
  onChangeReps,
  onBlurSet,
  registerRef,
  onBlockLayout,
  accessories,
  onEditNote,
  onEditTodayNote,
}: GroupTableProps) {
  const [editId, setEditId] = useState<string | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);

  const setById = new Map<string, WorkoutSet>();
  for (const m of members) for (const s of m.exercise.sets) setById.set(s.id, s);
  const focusStep = steps.find((s) => !setById.get(s.setId)?.completed);
  const editStep = editId ? steps.find((s) => s.setId === editId) : undefined;
  const panelStep = editStep ?? focusStep ?? steps[steps.length - 1];
  const rounds = steps[0]?.rounds ?? 0;
  const currentRound = panelStep?.round ?? rounds;
  const [gridWidth, setGridWidth] = useState(0);
  const { scrolls, colWidth } = groupGridLayout(gridWidth, rounds);
  const colStyle = scrolls ? { width: colWidth } : styles.colFlex;
  const viewportWidth = roundsViewport(gridWidth);

  // More rounds than fit: keep the current one in view.
  useEffect(() => {
    if (!scrolls) return;
    scrollRef.current?.scrollTo({
      x: scrollOffsetForRound(currentRound, rounds, colWidth, viewportWidth),
      animated: true,
    });
  }, [scrolls, currentRound, rounds, colWidth, viewportWidth]);

  const memberOf = (id: string) => members.find((m) => m.exercise.id === id);
  const panelMember = panelStep ? memberOf(panelStep.workoutExerciseId) : undefined;
  const panelSet = panelStep ? setById.get(panelStep.setId) : undefined;

  function stateOf(set: WorkoutSet): CellState {
    if (set.id === panelStep?.setId) return 'current';
    return set.completed ? 'done' : 'pending';
  }

  function press(set: WorkoutSet) {
    // A done cell opens in the panel to be corrected; the one that is up is already there.
    if (!set.completed || running) return;
    haptics.light();
    setEditId(set.id);
  }

  function renderCell(m: GroupMember, round: number) {
    const set = [...m.exercise.sets].sort((a, b) => a.setIndex - b.setIndex)[round - 1];
    if (!set) return <View key={round} style={[styles.cellSlot, colStyle]} />;
    const state = stateOf(set);
    const timed = m.timed !== undefined;
    const values = set.completed
      ? doneSetValues(set, inputs[set.id], unit, timed)
      : previousSetValues(m.previous, set.setIndex, timed);
    const parts = values ? setParts(values, unit) : null;
    // The spoken text keeps the full form: "80 kg × 8".
    const value = set.completed
      ? doneCell(set, inputs[set.id], unit, timed)
      : (previousCell(m.previous, set.setIndex, unit, timed) ?? '');
    // A loaded value is white, kg and reps alike; only the «anterior» of a pending cell is gray.
    const cellColor = set.completed ? 'textPrimary' : 'textDisabled';
    // The slot has no border, so every column gets the same share whatever its cell's border.
    return (
      <View key={set.id} style={[styles.cellSlot, colStyle]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${m.label}, vuelta ${round}, ${
            set.completed ? `hecha, ${value}` : state === 'current' ? 'te toca' : 'pendiente'
          }`}
          onPress={() => press(set)}
          style={[
            styles.cell,
            set.completed && styles.cellDone,
            state === 'current' ? styles.cellCurrent : !set.completed && styles.cellPending,
          ]}
        >
          <Text
            variant="numS"
            color={cellColor}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            style={styles.cellText}
          >
            {parts?.weight != null ? (
              <>
                {parts.weight}
                <Text variant="cellUnit" color={cellColor}>
                  {parts.unit}
                </Text>
                {`×${parts.value}`}
              </>
            ) : (
              (parts?.value ?? '')
            )}
          </Text>
        </Pressable>
      </View>
    );
  }

  const roundList = Array.from({ length: rounds }, (_, i) => i + 1);
  const columns = (
    <View style={scrolls ? undefined : styles.flex}>
      <View style={styles.gridRow}>
        {roundList.map((r) => (
          <View key={r} style={[styles.colHead, colStyle]}>
            <Text variant="label" color={r === currentRound ? 'accent' : 'textTertiary'}>
              {`V${r}`}
            </Text>
          </View>
        ))}
      </View>
      {members.map((m) => (
        <View key={m.exercise.id} style={styles.gridRow}>
          {roundList.map((r) => renderCell(m, r))}
        </View>
      ))}
    </View>
  );

  return (
    <View onLayout={(e) => onBlockLayout(e.nativeEvent.layout.y)} style={styles.card}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${groupTitle(kind, letter)}, vuelta ${currentRound} de ${rounds}`}
          accessibilityHint="Tocá para contraer"
          accessibilityState={{ expanded: true }}
          onPress={onCollapse}
          style={styles.title}
        >
          <Text variant="label" color="accent" numberOfLines={2}>
            {/* Non-breaking spaces: if it wraps, "VUELTA 2 DE 3" goes down whole. */}
            {`${groupTitle(kind, letter)} · VUELTA\u00A0${currentRound}\u00A0DE\u00A0${rounds}`}
          </Text>
          <Text variant="displayM" numberOfLines={2}>
            {groupShortName(members.map((m) => m.name))}
          </Text>
        </Pressable>
        <View
          accessible
          accessibilityLabel={`Descansos: ${formatClock(restBetweenExercisesSeconds)} entre ejercicios, ${formatClock(restBetweenRoundsSeconds)} entre vueltas`}
          style={styles.restChip}
        >
          <Text variant="numS" color="textSecondary">
            {`${formatClock(restBetweenExercisesSeconds)} · ${formatClock(restBetweenRoundsSeconds)}`}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Menú de ${groupTitle(kind, letter)}`}
          onPress={onOpenMenu}
          style={styles.menuSlot}
        >
          <Icon name="more" size={22} color="textSecondary" />
        </Pressable>
      </View>

      <View style={styles.grid} onLayout={(e) => setGridWidth(e.nativeEvent.layout.width)}>
        <View style={styles.nameCol}>
          <View style={styles.nameHead} />
          {members.map((m) => (
            <View key={m.exercise.id} style={styles.nameCell}>
              <GroupBadge label={m.label} active={m.exercise.id === panelStep?.workoutExerciseId} />
              <Text variant="caption" color="textBody" numberOfLines={2} style={styles.nameText}>
                {m.name}
              </Text>
            </View>
          ))}
        </View>
        {scrolls ? (
          <ScrollView
            ref={scrollRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={colWidth + GAP}
            decelerationRate="fast"
            style={styles.flex}
          >
            {columns}
          </ScrollView>
        ) : (
          <View style={styles.flex}>{columns}</View>
        )}
      </View>

      <View style={styles.legend}>
        <LegendItem style={styles.cellDone} label="Hoy" />
        <LegendItem style={styles.cellCurrent} label="Te toca" />
        <LegendItem style={styles.cellPending} label="Última vez · ✓ lo confirma" />
      </View>

      {panelStep && panelSet && panelMember ? (
        <View
          testID="group-panel"
          onLayout={(e) => onPanelBottom?.(e.nativeEvent.layout.y + e.nativeEvent.layout.height)}
        >
          <LoadPanel
            key={panelSet.id}
            step={panelStep}
            member={panelMember}
            set={panelSet}
            unit={unit}
            input={inputs[panelSet.id] ?? { kg: '', reps: '' }}
            running={running}
            shake={shake}
            correcting={editStep !== undefined}
            onStartSet={onStartSet}
            onFinishSet={onFinishSet}
            onCommitTime={onCommitTime}
            onChangeKg={onChangeKg}
            onChangeReps={onChangeReps}
            onBlurSet={onBlurSet}
            registerRef={registerRef}
            onCheck={() => {
              if (editStep) {
                // A correction is saved with the field's blur: the ✓ only closes it.
                onBlurSet(editStep.setId);
                setEditId(null);
                return;
              }
              onToggleComplete(panelSet.id);
            }}
            onUndo={() => onToggleComplete(panelSet.id)}
            onEditNote={onEditNote ? () => onEditNote(panelMember) : undefined}
            onEditTodayNote={onEditTodayNote ? () => onEditTodayNote(panelMember) : undefined}
            footer={
              accessories ? (
                <AccessoryStrip
                  chips={accessories.chips[panelMember.exercise.exerciseId] ?? []}
                  selected={panelSet.accessoryIds ?? []}
                  onToggle={(id, on) => accessories.onToggle(panelSet.id, id, on)}
                  inPanel
                />
              ) : undefined
            }
          />
        </View>
      ) : null}
    </View>
  );
}

function LegendItem({ style, label }: { style: object; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, style]} />
      <Text variant="caption" color="textTertiary">
        {label}
      </Text>
    </View>
  );
}

interface LoadPanelProps {
  step: ExecutionStep;
  member: GroupMember;
  set: WorkoutSet;
  unit: WeightUnit;
  input: SetInput;
  running: { setId: string; startedAt: number } | null;
  shake: { setId: string; n: number; field: 'kg' | 'reps' } | null;
  correcting: boolean;
  onStartSet: (setId: string) => void;
  onFinishSet: (setId: string) => void;
  onCommitTime: (setId: string, seconds: number) => void;
  onChangeKg: (setId: string, text: string) => void;
  onChangeReps: (setId: string, text: string) => void;
  onBlurSet: (setId: string) => void;
  registerRef: (key: string, el: TextInputInstance | null) => void;
  onCheck: () => void;
  onUndo: () => void;
  /** Opens the NoteComposer for this member's fixed note. */
  onEditNote?: () => void;
  /** Opens this member's today's note (the "Hoy" button). */
  onEditTodayNote?: () => void;
  /** Under the inputs (the AccessoryStrip). */
  footer?: ReactNode;
}

/** "AHORA · A1 · PRESS BANCA · V2", ant. on the right, and KG / REPS (or TIEMPO ▶) and the ✓. */
function LoadPanel({
  step,
  member,
  set,
  unit,
  input,
  running,
  shake,
  correcting,
  onStartSet,
  onFinishSet,
  onCommitTime,
  onChangeKg,
  onChangeReps,
  onBlurSet,
  registerRef,
  onCheck,
  onUndo,
  onEditNote,
  onEditTodayNote,
  footer,
}: LoadPanelProps) {
  const reduced = useReducedMotion();
  const { exercise, timed } = member;
  const round = step.round ?? set.setIndex + 1;
  const index = exercise.sets.findIndex((s) => s.id === set.id);
  const previous = previousCell(member.previous, set.setIndex, unit, timed !== undefined);
  const shakeX = useSharedValue(0);
  const firstShake = useRef(shake?.setId === set.id ? shake.n : 0);
  const shakeN = shake?.setId === set.id ? shake.n : 0;
  const shakeField = shake?.setId === set.id ? shake.field : undefined;
  useEffect(() => {
    if (shakeN === firstShake.current) return;
    firstShake.current = shakeN;
    if (reduced) return;
    shakeX.value = 0;
    const one = () => [
      withTiming(SHAKE_DX, { duration: SHAKE_MS / 4 }),
      withTiming(-SHAKE_DX, { duration: SHAKE_MS / 2 }),
      withTiming(0, { duration: SHAKE_MS / 4 }),
    ];
    shakeX.value = withSequence(...one(), ...one());
  }, [shakeN, reduced, shakeX]);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shakeX.value }] }));

  // Keyboard bar: kg -> reps, reps closes the keyboard (the check completes the step).
  const repsEl = useRef<TextInputInstance | null>(null);
  const kgBar = useKeyboardBar(() => repsEl.current?.focus());
  const repsBar = useKeyboardBar();
  const [kgFocus, setKgFocus] = useState(false);
  const [repsFocus, setRepsFocus] = useState(false);
  const head = `${correcting ? 'CORRIGIENDO' : 'AHORA'} · ${member.label} · ${member.name} · V${round}`;
  const where = `${member.label}, vuelta ${round}`;
  const panelRepsPlaceholder =
    plannedRepsForSet(exercise.plannedSetReps, index) || exercise.plannedReps;
  const panelRepsText = input.reps === '' ? panelRepsPlaceholder : input.reps;
  const durations = exercise.plannedSetDurations ?? [];
  const plannedSeconds = durations[index] ?? durations[durations.length - 1];

  return (
    <View style={styles.panel}>
      <View style={styles.panelHead}>
        <Text variant="label" color="accent" numberOfLines={1} style={styles.flex}>
          {head}
        </Text>
        <Text variant="caption" color="textTertiary" numberOfLines={1} style={styles.panelPrev}>
          {previous ? `ant. ${previous}` : 'ant. —'}
        </Text>
      </View>
      {onEditNote ? (
        <View style={styles.noteRow}>
          <View style={styles.flex}>
            <PinnedNote note={member.pinnedNote} name={member.name} onPress={onEditNote} />
          </View>
          {onEditTodayNote ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                member.exercise.note
                  ? `Nota de hoy de ${member.name}: ${member.exercise.note}`
                  : `Nota de hoy de ${member.name}`
              }
              onPress={onEditTodayNote}
              style={[
                styles.todayBtn,
                member.exercise.note ? styles.todayFilled : styles.todayEmpty,
              ]}
            >
              <Icon name="note" size={15} color={member.exercise.note ? 'accent' : 'textPrimary'} />
              <Text variant="buttonS" color={member.exercise.note ? 'accent' : 'textPrimary'}>
                Hoy
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {timed ? (
        <TimeSetRow
          index={round}
          previousText={previous}
          seconds={set.durationSeconds}
          plannedSeconds={
            plannedSeconds ?? (set.completed ? undefined : DEFAULT_SET_DURATION_SECONDS)
          }
          usesLoad={timed.usesLoad}
          kg={input.kg}
          completed={set.completed}
          startedAt={running?.setId === set.id ? running.startedAt : undefined}
          focused={!set.completed}
          shakeSignal={shakeN}
          onChangeKg={(t) => onChangeKg(set.id, t)}
          onBlurKg={() => onBlurSet(set.id)}
          kgInputRef={(el) => registerRef(`${set.id}:kg`, el)}
          onStart={() => onStartSet(set.id)}
          onFinish={() => onFinishSet(set.id)}
          onUndo={onUndo}
          onCommitTime={(sec) => onCommitTime(set.id, sec)}
        />
      ) : (
        <View style={styles.inputs}>
          <View style={styles.field}>
            <Animated.View
              style={[styles.box, kgFocus && styles.boxFocused, shakeField === 'kg' && shakeStyle]}
            >
              <TextInput
                ref={(el) => registerRef(`${set.id}:kg`, el)}
                style={styles.input}
                value={input.kg}
                onChangeText={(t) => onChangeKg(set.id, t)}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={colors.textDisabled}
                selectionColor={colors.accent}
                selectTextOnFocus
                accessibilityLabel={`Kg, ${where}`}
                onFocus={() => {
                  setKgFocus(true);
                  kgBar.onFocus();
                }}
                onBlur={() => {
                  setKgFocus(false);
                  kgBar.onBlur();
                  onBlurSet(set.id);
                }}
              />
              <Text variant="tagSmall" color="textTertiary" style={styles.unitLabel}>
                {unit === 'kg' ? 'Kg' : 'Lb'}
              </Text>
            </Animated.View>
          </View>
          <View style={styles.field}>
            <Animated.View
              style={[
                styles.box,
                repsFocus && styles.boxFocused,
                shakeField === 'reps' && shakeStyle,
              ]}
            >
              <TextInput
                ref={(el) => {
                  repsEl.current = el;
                  registerRef(`${set.id}:reps`, el);
                }}
                style={[styles.input, repsNeedsSmallType(panelRepsText) && styles.inputSmall]}
                value={input.reps}
                onChangeText={(t) => onChangeReps(set.id, t)}
                keyboardType="number-pad"
                placeholder={panelRepsPlaceholder}
                placeholderTextColor={colors.textDisabled}
                selectionColor={colors.accent}
                selectTextOnFocus
                accessibilityLabel={`Repeticiones, ${where}`}
                onFocus={() => {
                  setRepsFocus(true);
                  repsBar.onFocus();
                }}
                onBlur={() => {
                  setRepsFocus(false);
                  repsBar.onBlur();
                  onBlurSet(set.id);
                }}
              />
              <Text variant="tagSmall" color="textTertiary" style={styles.unitLabel}>
                Reps
              </Text>
            </Animated.View>
          </View>
          <PressableScale
            accessibilityRole="checkbox"
            accessibilityLabel={`Completar ${where}`}
            accessibilityState={{ checked: set.completed }}
            onPress={() => {
              if (!set.completed) haptics.success();
              onCheck();
            }}
            scaleTo={1}
            style={[styles.check, set.completed && styles.checkDone]}
          >
            <Icon
              name="check"
              size={26}
              color={set.completed ? 'onAccent' : 'accent'}
              strokeWidth={3.2}
            />
          </PressableScale>
        </View>
      )}
      {footer}
    </View>
  );
}

interface GroupDoneRowProps {
  kind: GroupKind;
  letter: string;
  rounds: number;
  members: GroupMember[];
  unit: WeightUnit;
  onOpen: () => void;
  onBlockLayout: (y: number) => void;
}

/** The collapsed finished group: green 64 pt row with the best of each member. */
export function GroupDoneRow({
  kind,
  letter,
  rounds,
  members,
  unit,
  onOpen,
  onBlockLayout,
}: GroupDoneRowProps) {
  const bestList = members.flatMap((m) => {
    const best = bestText(m.exercise, unit, m.timed !== undefined);
    return best === undefined ? [] : [{ id: m.exercise.id, name: m.name, best }];
  });
  const bests = bestList.map((b) => `${b.name} ${b.best}`).join(' · ');
  const title = `${groupTitle(kind, letter)} · ${turns(rounds)}`;
  return (
    <View onLayout={(e) => onBlockLayout(e.nativeEvent.layout.y)} style={styles.doneCard}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}${bests ? `, ${bests}` : ''}`}
        accessibilityHint="Tocá para abrir y editar"
        onPress={onOpen}
        style={styles.doneRow}
      >
        <View style={styles.doneDisc}>
          <Icon name="check" size={16} color="onAccent" strokeWidth={3.2} />
        </View>
        <View style={styles.flex}>
          <Text variant="displayS" color="success" numberOfLines={1}>
            {title}
          </Text>
          {bests ? (
            <Text variant="caption" color="textTertiary" numberOfLines={1}>
              {bestList.map((b, i) => (
                <Text key={b.id} variant="caption" color="textTertiary">
                  {i > 0 ? ' · ' : ''}
                  {`${b.name} `}
                  <Text variant="caption" color="textPrimary" style={styles.doneBest}>
                    {b.best}
                  </Text>
                </Text>
              ))}
            </Text>
          ) : null}
        </View>
      </Pressable>
    </View>
  );
}

interface GroupRowProps {
  kind: GroupKind;
  letter: string;
  members: GroupMember[];
  rounds: number;
  /** The one that comes after the open exercise (stronger), or a later one. */
  next: boolean;
  onOpen: () => void;
  onBlockLayout: (y: number) => void;
}

/** A group that was not started (or was folded with sets left): a compact row that opens it. */
export function GroupRow({
  kind,
  letter,
  members,
  rounds,
  next,
  onOpen,
  onBlockLayout,
}: GroupRowProps) {
  const title = `${groupTitle(kind, letter)} · ${groupShortName(members.map((m) => m.name))}`;
  return (
    <View
      onLayout={(e) => onBlockLayout(e.nativeEvent.layout.y)}
      style={next ? styles.nextCard : styles.laterCard}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${next ? 'Siguiente: ' : ''}${title}, ${turns(rounds).toLowerCase()}`}
        accessibilityHint="Tocá para abrir"
        onPress={onOpen}
        style={styles.groupRow}
      >
        <View style={styles.flex}>
          {next ? <Text variant="label">Siguiente</Text> : null}
          <Text variant="displayS" color={next ? 'textPrimary' : 'textTertiary'} numberOfLines={1}>
            {title}
          </Text>
        </View>
        <Text variant="numMd" color={next ? 'textSecondary' : 'textTertiary'}>
          {turns(rounds).toLowerCase()}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: {
    paddingTop: space.md + 2,
    paddingBottom: space.sm + 2,
    paddingHorizontal: space.sm,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.accentBorder,
    gap: space.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
    paddingLeft: space.sm - 2,
  },
  title: { flex: 1, gap: 2, minHeight: hit.min },
  restChip: {
    height: 36,
    paddingHorizontal: space.sm + 2,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceRaised,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuSlot: {
    width: hit.min,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: { flexDirection: 'row', gap: GAP, paddingHorizontal: GRID_PAD },
  nameCol: { width: NAME_COL, gap: GAP },
  nameCell: {
    height: CELL,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    overflow: 'hidden',
  },
  // minWidth 0: a very long word is cut inside the column instead of running under the cells.
  nameText: { flex: 1, minWidth: 0 },
  nameHead: { height: 16 },
  colHead: { height: 16, minWidth: MIN_COL, alignItems: 'center', justifyContent: 'center' },
  colFlex: { flex: 1 },
  gridRow: { flexDirection: 'row', gap: GAP, marginBottom: GAP },
  cell: {
    height: CELL,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
    borderWidth: stroke.hairline,
    borderColor: colors.transparent,
  },
  cellSlot: { minWidth: MIN_COL, height: CELL },
  cellText: { textAlign: 'center' },
  cellDone: { backgroundColor: colors.successMuted },
  cellCurrent: { borderWidth: stroke.thick, borderColor: colors.accent },
  cellPending: { borderWidth: stroke.hairline, borderColor: colors.border },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.md,
    paddingHorizontal: GRID_PAD,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 2 },
  legendDot: {
    width: 14,
    height: 14,
    borderRadius: radii.xs * 2,
    borderWidth: stroke.hairline,
    borderColor: colors.transparent,
  },
  badge: {
    minWidth: 28,
    height: 24,
    paddingHorizontal: space.xs + 2,
    borderRadius: radii.sm - 2,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeActive: { backgroundColor: colors.accent },
  panel: {
    gap: space.sm,
    // The orange 1.5 pt border (SS2 c, AC2) is half a point wider than the old hairline: the
    // padding gives it back so the content stays where it was.
    padding: space.sm - (stroke.regular - stroke.hairline),
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceRaised,
    borderWidth: stroke.regular,
    borderColor: colors.accent,
  },
  panelPrev: { flexShrink: 1, maxWidth: '45%' },
  panelHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  inputs: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  field: { flex: 1 },
  // The box holds the number and, under it, the unit (SS2 c): "77,5" over "KG".
  box: {
    height: INPUT_H,
    borderRadius: radii.md,
    backgroundColor: colors.background,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  boxFocused: { borderWidth: stroke.thick, borderColor: colors.accent },
  input: {
    ...inputType.numMInput,
    flex: 1,
    padding: 0,
    paddingBottom: 12,
    textAlign: 'center',
    color: colors.textPrimary,
  },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  todayBtn: {
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs + 2,
    paddingHorizontal: space.md - 2,
    borderRadius: radii.md,
  },
  todayEmpty: { borderWidth: stroke.hairline, borderColor: colors.borderStrong },
  todayFilled: { backgroundColor: colors.accentMuted },
  inputSmall: { ...inputType.numMInputSmall },
  unitLabel: {
    pointerEvents: 'none',
    position: 'absolute',
    bottom: 4,
    left: 0,
    right: 0,
    textAlign: 'center',
  },
  check: {
    width: INPUT_H,
    height: INPUT_H,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    borderWidth: stroke.regular,
    borderColor: colors.accent,
    backgroundColor: colors.accentFaint,
  },
  checkDone: { backgroundColor: colors.success, borderColor: colors.success },
  doneCard: {
    borderRadius: radii.lg,
    backgroundColor: colors.successFaint,
    borderWidth: stroke.hairline,
    borderColor: colors.successBorder,
    overflow: 'hidden',
  },
  doneRow: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md + 2,
  },
  doneBest: { fontFamily: fonts.bodyBold },
  doneDisc: {
    width: 28,
    height: 28,
    borderRadius: radii.pill,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextCard: {
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  laterCard: {
    borderRadius: radii.lg,
    borderWidth: stroke.hairline,
    borderColor: colors.divider,
    overflow: 'hidden',
  },
  groupRow: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md + 2,
  },
});
