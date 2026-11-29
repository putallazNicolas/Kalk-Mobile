import { formatDurationLabel } from '@gym/core';
import { useRef, useState } from 'react';
import { StyleSheet, TextInput, type StyleProp, type TextStyle } from 'react-native';

import { secondsFromDigits, timeDigits } from '../lib/timeFormat';
import { colors, inputType, radii, stroke } from '../theme';

interface TimeInputProps {
  /** What the cell showed before: shown as the placeholder and restored when nothing is typed. */
  previousSeconds?: number;
  /** Called with the typed time (1..3599) when the field loses focus or is submitted. */
  onCommit: (seconds: number) => void;
  /** Nothing typed: the previous value stays. */
  onCancel: () => void;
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
  accessibilityLabel,
  style,
}: TimeInputProps) {
  const [digits, setDigits] = useState('');
  const closed = useRef(false);
  const seconds = secondsFromDigits(digits);

  function close() {
    if (closed.current) return;
    closed.current = true;
    if (seconds === null) onCancel();
    else onCommit(Math.max(seconds, 1));
  }

  return (
    <TextInput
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
      onBlur={close}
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
