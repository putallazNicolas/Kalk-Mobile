import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputInstance,
} from 'react-native';

import { LOGIN_CODE_LENGTH } from '@gym/core';

import {
  codeDigits,
  parsePastedCode,
  sanitizeCode,
  shouldAutoSubmit,
} from '../../lib/account/code';
import { androidLook } from '../../lib/account/platformLook';
import { colors, radii, space } from '../../theme';
import { Text } from '../Text';

export type CodeInputState = 'idle' | 'verifying' | 'error';

interface CodeInputProps {
  value: string;
  onChange: (code: string) => void;
  /** Called once, when the code reaches 6 digits (typed, pasted or offered by the keyboard). */
  onComplete: (code: string) => void;
  state?: CodeInputState;
  editable?: boolean;
  autoFocus?: boolean;
  /** Android: called with the code found in the clipboard (or null) so the screen can show "Pegar". */
  onClipboardCode?: (code: string | null) => void;
  /** Change it to focus the field again (after a failed attempt). */
  focusSignal?: number;
}

const BOX_HEIGHT = 60;

function borderFor(state: CodeInputState, filled: boolean, focused: boolean) {
  if (state === 'verifying') return { width: 2, color: colors.success };
  if (state === 'error') return { width: 2, color: colors.danger };
  if (focused) return { width: 2, color: colors.accent };
  if (filled) return { width: 1.5, color: colors.textDisabled };
  return { width: 1, color: colors.border };
}

/**
 * CodeInput (design/S11): an invisible TextInput (number pad, one-time-code autofill: "Desde Mail"
 * on iOS) over six 60 pt boxes. It sends itself on the sixth digit.
 */
export function CodeInput({
  value,
  onChange,
  onComplete,
  state = 'idle',
  editable = true,
  autoFocus = true,
  onClipboardCode,
  focusSignal = 0,
}: CodeInputProps) {
  const ref = useRef<TextInputInstance>(null);
  const [focused, setFocused] = useState(false);
  const digits = codeDigits(value);
  const current = Math.min(value.length, LOGIN_CODE_LENGTH - 1);

  const change = useCallback(
    (raw: string) => {
      // One-time-code autofill and pastes can bring "482 913": parse before cleaning.
      const next = sanitizeCode(parsePastedCode(raw) ?? raw);
      if (next === value) return;
      onChange(next);
      if (shouldAutoSubmit(value, next)) onComplete(next);
    },
    [value, onChange, onComplete],
  );

  useEffect(() => {
    if (focusSignal > 0) ref.current?.focus();
  }, [focusSignal]);

  // Android offers "Pegar" while the clipboard holds a code.
  useEffect(() => {
    if (!androidLook || !onClipboardCode) return;
    let alive = true;
    const read = () => {
      Clipboard.getStringAsync().then(
        (text) => alive && onClipboardCode(parsePastedCode(text)),
        () => alive && onClipboardCode(null),
      );
    };
    read();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && read());
    return () => {
      alive = false;
      sub.remove();
    };
  }, [onClipboardCode]);

  return (
    <Pressable style={styles.row} onPress={() => ref.current?.focus()} accessible={false}>
      {digits.map((digit, i) => {
        const border = borderFor(state, digit !== '', focused && state === 'idle' && i === current);
        return (
          <View
            key={i}
            style={[styles.box, { borderWidth: border.width, borderColor: border.color }]}
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
          >
            <Text variant="numL" color={digit ? 'textPrimary' : 'textDisabled'}>
              {digit}
            </Text>
          </View>
        );
      })}
      <TextInput
        ref={ref}
        value={value}
        onChangeText={change}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        editable={editable && state !== 'verifying'}
        autoFocus={autoFocus}
        keyboardType="number-pad"
        maxLength={LOGIN_CODE_LENGTH}
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        caretHidden
        selectionColor={colors.transparent}
        accessibilityLabel="Código de 6 números"
        style={styles.hidden}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.sm },
  box: {
    flex: 1,
    height: BOX_HEIGHT,
    borderRadius: radii.md + 2,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Covers the boxes, invisible: taps and the autofill land on it.
  hidden: {
    ...StyleSheet.absoluteFill,
    opacity: 0.015,
    color: colors.transparent,
    outlineWidth: 0,
  },
});
