import { useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, type TextInputInstance } from 'react-native';

import { colors, inputType, radii, space, stroke } from '../../theme';
import { Icon } from '../icons';

interface EmailFieldProps {
  value: string;
  onChangeText: (value: string) => void;
  onSubmit: () => void;
  editable?: boolean;
  autoFocus?: boolean;
}

/** EmailField (design/S11): 56 pt, radius 14, envelope icon. A long email shows its end. */
export function EmailField({
  value,
  onChangeText,
  onSubmit,
  editable = true,
  autoFocus = false,
}: EmailFieldProps) {
  const ref = useRef<TextInputInstance>(null);
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      style={[styles.field, focused && styles.focused]}
      onPress={() => ref.current?.focus()}
      accessible={false}
    >
      <Icon name="mail" size={20} color="textTertiary" strokeWidth={2.2} />
      <TextInput
        ref={ref}
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onSubmitEditing={onSubmit}
        editable={editable}
        autoFocus={autoFocus}
        placeholder="tu@email.com"
        placeholderTextColor={colors.textDisabled}
        selectionColor={colors.accent}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="send"
        // Keeps the keyboard up on submit: an error or the no-signal notice shows with it open.
        submitBehavior="submit"
        accessibilityLabel="Email"
        style={[inputType.emailInput, styles.input]}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    paddingHorizontal: 14,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
  },
  // outlineWidth 0: the browser's focus ring (web preview) is not part of the design.
  // Focus: 2 pt orange ring inside the 56 pt box (design/A2).
  focused: { borderWidth: stroke.thick, borderColor: colors.accent },
  input: {
    flex: 1,
    height: 56,
    color: colors.textPrimary,
    padding: 0,
    outlineWidth: 0,
    outlineStyle: 'solid',
  },
});
