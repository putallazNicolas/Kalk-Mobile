import { TODAY_NOTE_MAX_LENGTH } from '@gym/core';
import { useEffect, useRef, useState } from 'react';
import {
  Modal,
  PanResponder,
  type PanResponderInstance,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { DEV_KEYBOARD_HEIGHT } from '../lib/devKeyboard';
import { formatClock } from '../lib/format';
import { haptics } from '../lib/haptics';
import { TODAY_NOTE_SHORTCUTS, FIXED_NOTE_SHORTCUTS, appendShortcut, cleanNote } from '../lib/note';
import { useKeyboardHeight } from '../lib/useKeyboardHeight';
import { useNow } from '../lib/useNow';
import { colors, hit, inputType, radii, space, stroke } from '../theme';

import { Icon } from './icons';
import { Text } from './Text';

export type NoteKind = 'fixed' | 'today';

interface NoteComposerProps {
  visible: boolean;
  kind: NoteKind;
  /** Exercise name, in the header. */
  exerciseName: string;
  /** The note as it is now ("" when none). */
  value: string;
  /** Epoch ms when the running rest ends: the header shows it while the rest bar is hidden. */
  restEndsAt?: number | null;
  /** Listo, tap outside or swipe down: the cleaned text, or null when nothing is left. */
  onSave: (text: string | null) => void;
  onClose: () => void;
}

/** Height of the shortcut row above the keyboard. */
export const SHORTCUT_BAR_HEIGHT = 52;
const SWIPE_CLOSE = 60;
const SHAKE_DX = 6;

/**
 * Sheet to write a note (design/S10 NoteComposer, one for the fixed note and for today's). It sits
 * above the keyboard by the measured keyboard height (the same strategy as Entrenando, not a
 * KeyboardAvoidingView) with a row of shortcuts of our own on top of it. Tapping outside or swiping
 * down saves; "Borrar" empties the field; "Listo" saves. While it is open the rest bar is hidden by
 * the caller: the rest keeps running and shows in the header, and shakes when it ends.
 */
export function NoteComposer(props: NoteComposerProps) {
  // The current `save`, read only when a gesture or Back ends.
  const saveRef = useRef<() => void>(() => undefined);
  if (!props.visible) return null;
  return (
    // A Modal is a new native window: it needs its own provider to measure the insets. The back
    // button (Android) saves like a tap outside.
    <Modal transparent animationType="fade" visible onRequestClose={() => saveRef.current()}>
      <SafeAreaProvider>
        <ComposerBody {...props} saveRef={saveRef} />
      </SafeAreaProvider>
    </Modal>
  );
}

function ComposerBody({
  kind,
  exerciseName,
  value,
  restEndsAt,
  onSave,
  onClose,
  saveRef,
}: NoteComposerProps & { saveRef: { current: () => void } }) {
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const [draft, setDraft] = useState(value);
  const closed = useRef(false);
  const lifted = Platform.OS === 'ios' || DEV_KEYBOARD_HEIGHT !== null;
  const shortcuts = kind === 'fixed' ? FIXED_NOTE_SHORTCUTS : TODAY_NOTE_SHORTCUTS;
  const latest = useRef(draft);
  useEffect(() => {
    latest.current = draft;
  });

  const save = () => {
    if (closed.current) return;
    closed.current = true;
    onSave(cleanNote(latest.current));
    onClose();
  };
  useEffect(() => {
    saveRef.current = save;
  });

  // Swipe down on the header saves. Built once in an effect: it only reads `saveRef` at the end of
  // a gesture, never while rendering.
  const [pan, setPan] = useState<PanResponderInstance | null>(null);
  useEffect(() => {
    setPan(
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderRelease: (_e, g) => {
          if (g.dy > SWIPE_CLOSE) saveRef.current();
        },
      }),
    );
  }, [saveRef]);

  const bar = (
    <ScrollView
      horizontal
      keyboardShouldPersistTaps="always"
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chips}
    >
      {shortcuts.map((s) => (
        <Pressable
          key={s}
          accessibilityRole="button"
          accessibilityLabel={s.replace(': ', '')}
          onPress={() => setDraft((d) => appendShortcut(d, s))}
          style={({ pressed }) => [styles.chip, pressed && styles.chipPressed]}
        >
          <Text variant="segmentM">{s.replace(': ', '')}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );

  const barLift = lifted ? keyboard : 0;
  const sheetLift = lifted ? keyboard + SHORTCUT_BAR_HEIGHT : 0;
  const title = `${kind === 'fixed' ? 'Nota fija' : 'Nota de hoy'} · ${exerciseName}`;
  const hint =
    kind === 'fixed'
      ? `Se ve cada vez que hagas ${exerciseName.toLowerCase()}.`
      : 'La próxima vez: «La última vez».';

  return (
    <View style={styles.root}>
      <Pressable
        style={StyleSheet.absoluteFill}
        accessibilityLabel="Guardar y cerrar"
        onPress={save}
      >
        <View style={[StyleSheet.absoluteFill, styles.scrim]} />
      </Pressable>
      <View
        style={[
          styles.sheet,
          {
            marginBottom: sheetLift,
            paddingBottom: lifted && keyboard > 0 ? space.md : insets.bottom + space.md,
          },
        ]}
      >
        <View {...(pan?.panHandlers ?? {})} style={styles.header}>
          <View style={styles.titleRow}>
            <Icon name={kind === 'fixed' ? 'pin' : 'note'} size={16} color="textPrimary" />
            <Text variant="label" color="textBody" numberOfLines={1} style={styles.title}>
              {title}
            </Text>
          </View>
          {restEndsAt ? <RestChip endsAt={restEndsAt} /> : null}
        </View>
        <TextInput
          autoFocus
          multiline
          value={draft}
          onChangeText={setDraft}
          maxLength={Math.max(TODAY_NOTE_MAX_LENGTH, value.length)}
          placeholder={kind === 'fixed' ? 'Asiento, agarre, polea…' : 'Cómo te fue hoy…'}
          placeholderTextColor={colors.textDisabled}
          selectionColor={colors.accent}
          accessibilityLabel={kind === 'fixed' ? 'Nota fija' : 'Texto de la nota de hoy'}
          style={styles.field}
          textAlignVertical="top"
        />
        {!lifted ? <View style={styles.inlineBar}>{bar}</View> : null}
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Borrar"
            onPress={() => setDraft('')}
            style={styles.clear}
          >
            <Text variant="buttonS" color="textSecondary">
              Borrar
            </Text>
          </Pressable>
          <Text variant="hint" color="textTertiary" style={styles.hint}>
            {hint}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Listo"
            onPress={save}
            style={styles.done}
          >
            <Text variant="buttonM" color="onAccent">
              Listo
            </Text>
          </Pressable>
        </View>
      </View>
      {lifted ? (
        <View
          accessibilityLabel="Atajos de la nota"
          style={[styles.shortcutBar, { bottom: barLift }]}
        >
          {bar}
        </View>
      ) : null}
    </View>
  );
}

/** "DESCANSO 1:12" in the header: it keeps counting, and shakes with a haptic when it hits zero. */
function RestChip({ endsAt }: { endsAt: number }) {
  const reduced = useReducedMotion();
  const now = useNow(250);
  const remaining = Math.max(0, Math.ceil((endsAt - now) / 1000));
  const done = remaining <= 0;
  const wasDone = useRef(done);
  const shake = useSharedValue(0);

  useEffect(() => {
    if (done && !wasDone.current) {
      haptics.warning();
      if (!reduced)
        shake.set(
          withSequence(
            withTiming(SHAKE_DX, { duration: 60 }),
            withTiming(-SHAKE_DX, { duration: 120 }),
            withTiming(SHAKE_DX, { duration: 120 }),
            withTiming(0, { duration: 60 }),
          ),
        );
    }
    wasDone.current = done;
  }, [done, reduced, shake]);

  const style = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));
  return (
    <Animated.View
      testID="note-rest-chip"
      accessibilityLabel={done ? 'Descanso terminado' : `Descanso ${formatClock(remaining)}`}
      style={[styles.restChip, done && styles.restChipDone, style]}
    >
      <Text variant="numMd" color={done ? 'success' : 'textBody'}>
        {done ? 'A LA BARRA' : `DESCANSO ${formatClock(remaining)}`}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: { backgroundColor: colors.scrim },
  sheet: {
    gap: space.sm + 2,
    paddingTop: space.md,
    paddingHorizontal: space.md + 2,
    borderTopLeftRadius: radii.xxl,
    borderTopRightRadius: radii.xxl,
    backgroundColor: colors.surfaceRaised,
    borderTopWidth: stroke.hairline,
    borderTopColor: colors.borderRaised,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    minHeight: 28,
  },
  titleRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: { flex: 1, minWidth: 0 },
  restChip: {
    height: 28,
    paddingHorizontal: space.sm + 2,
    borderRadius: radii.lg,
    justifyContent: 'center',
    backgroundColor: colors.border,
  },
  restChipDone: { backgroundColor: colors.successMuted },
  field: {
    minHeight: 52,
    maxHeight: 92,
    paddingHorizontal: space.md,
    paddingTop: space.sm + 2,
    paddingBottom: space.sm + 2,
    borderRadius: radii.lg - 2,
    backgroundColor: colors.background,
    borderWidth: stroke.thick,
    borderColor: colors.accent,
    color: colors.textPrimary,
    ...inputType.noteInput,
  },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 2 },
  clear: { height: hit.min, paddingHorizontal: space.md - 2, justifyContent: 'center' },
  hint: { flex: 1 },
  done: {
    height: hit.min,
    paddingHorizontal: space.xl - 2,
    borderRadius: radii.lg - 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  shortcutBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: SHORTCUT_BAR_HEIGHT,
    justifyContent: 'center',
    backgroundColor: colors.border,
    borderTopWidth: stroke.hairline,
    borderTopColor: colors.borderStrong,
  },
  inlineBar: { height: 44 },
  chips: { alignItems: 'center', gap: space.sm - 2, paddingHorizontal: space.sm },
  chip: {
    height: 36,
    paddingHorizontal: space.md,
    borderRadius: radii.pill,
    justifyContent: 'center',
    backgroundColor: colors.borderStrong,
  },
  chipPressed: { backgroundColor: colors.textDisabled },
});
