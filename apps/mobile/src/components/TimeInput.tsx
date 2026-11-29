import { formatDurationLabel } from '@gym/core';
import { useEffect, useRef, useState } from 'react';
import {
  StyleSheet,
  TextInput,
  type StyleProp,
  type TextInputInstance,
  type TextStyle,
} from 'react-native';

import { timeBar, type TimeBarActions } from '../lib/timeBar';
import { secondsFromDigits, timeDigits } from '../lib/timeFormat';
import { colors, inputType, radii, stroke } from '../theme';

interface TimeInputProps {
  /** What the cell showed before: shown as the placeholder and restored when nothing is typed. */
  previousSeconds?: number;
  /** Called with the typed time (1..3599) when the field loses focus or is submitted. */
  onCommit: (seconds: number) => void;
  /** Nothing typed: the previous value stays. */
  onCancel: () => void;
  /** "Siguiente" of the keyboard bar: called after saving, to open the next pending set. */
  onNext?: () => void;
  accessibilityLabel: string;
  style?: StyleProp<TextStyle>;
}

/**
 * Number-pad field of a timed set (design/S7 §2 TimeInput). The digits fill from the right:
 * 5 → 0:05, 52 → 0:52, 130 → 1:30, up to 59:59. Empty goes back to the previous value. The iOS
 * number pad has no return key: leaving the field (tapping elsewhere, scrolling) commits.
 */
export function TimeInput({
  previousSeconds,
  onCommit,
  onCancel,
  onNext,
  accessibilityLabel,
  style,
}: TimeInputProps) {
  const [digits, setDigits] = useState('');
  const closed = useRef(false);
  const inputRef = useRef<TextInputInstance>(null);
  const seconds = secondsFromDigits(digits);

  function close() {
    if (closed.current) return;
    closed.current = true;
    if (seconds === null) onCancel();
    else onCommit(Math.max(seconds, 1));
  }
  const latest = useRef({ close, onNext });
  useEffect(() => {
    latest.current = { close, onNext };
  });

  // The keyboard bar of the screen acts on the focused field.
  const actions = useRef<TimeBarActions>({
    next: () => {
      latest.current.close();
      latest.current.onNext?.();
    },
    done: () => inputRef.current?.blur(),
  });
  useEffect(() => {
    const mine = actions.current;
    return () => timeBar.clear(mine);
  }, []);

  return (
    <TextInput
      ref={inputRef}
      autoFocus
      style={[styles.input, style]}
      value={seconds === null ? '' : formatDurationLabel(seconds)}
      placeholder={previousSeconds === undefined ? '0:00' : formatDurationLabel(previousSeconds)}
      placeholderTextColor={colors.textDisabled}
      onChangeText={(text) => {
        const next = timeDigits(text);
        // A fifth digit does not fit in mm:ss: the field keeps what it had.
        if (next.length <= 4) setDigits(next);
      }}
      keyboardType="number-pad"
      selectionColor={colors.accent}
      accessibilityLabel={accessibilityLabel}
      onFocus={() => timeBar.set(actions.current)}
      onBlur={() => {
        timeBar.clear(actions.current);
        close();
      }}
      onSubmitEditing={close}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    ...inputType.numMInput,
    width: 72,
    height: 42,
    padding: 0,
    textAlign: 'center',
    color: colors.textPrimary,
    backgroundColor: colors.background,
    borderRadius: radii.sm,
    borderWidth: stroke.thick,
    borderColor: colors.accent,
  },
});
