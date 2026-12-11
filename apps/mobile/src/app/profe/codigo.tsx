import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { AuthButton } from '../../components/account/AuthButton';
import { AuthScreen } from '../../components/account/AuthScreen';
import { KeyboardDock } from '../../components/account/KeyboardDock';
import { Icon } from '../../components/icons';
import { Text } from '../../components/Text';
import { androidLook } from '../../lib/account/platformLook';
import { codeChars, maskCode } from '../../lib/coach/inviteFormat';
import { colors, inputType, radii, space, stroke } from '../../theme';

/** CodeEntry (design/S12 P3 «escribir código»): the mask KLK-0000 fills itself; «Seguir» rides the keyboard. */
export default function CodeEntryRoute() {
  const router = useRouter();
  const params = useLocalSearchParams<{ codigo?: string }>();
  const [chars, setChars] = useState(() => codeChars(params.codigo ?? ''));
  const [focused, setFocused] = useState(true);
  const complete = chars.length === 4;

  function next() {
    if (complete) router.push({ pathname: '/profe/aceptar', params: { codigo: chars } });
  }

  return (
    <AuthScreen
      onBack={() => router.back()}
      barTitle="Código de tu profe"
      topSpace={0}
      footer={
        <KeyboardDock>
          <AuthButton title="Seguir" disabled={!complete} onPress={next} />
        </KeyboardDock>
      }
    >
      <View style={styles.body}>
        {androidLook ? null : (
          <Text variant="displayL" accessibilityRole="header">
            Código de tu profe
          </Text>
        )}
        <Text variant="authBody" color="textBody">
          El que te mandó por WhatsApp o te dictó en el gym.
        </Text>
        <View style={[styles.input, focused && styles.inputFocused]}>
          <Icon name="students" size={20} color="textTertiary" />
          <TextInput
            value={maskCode(chars)}
            onChangeText={(text) => setChars(codeChars(text))}
            onSubmitEditing={next}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            accessibilityLabel="Código de tu profe"
            placeholder="KLK-0000"
            placeholderTextColor={colors.textDisabled}
            selectionColor={colors.accent}
            autoFocus
            autoCapitalize="characters"
            autoCorrect={false}
            spellCheck={false}
            returnKeyType="go"
            style={styles.text}
          />
        </View>
        <Text variant="authHint" color="textTertiary">
          Las mayúsculas y el guion se ponen solos.
        </Text>
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.md },
  input: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: 14,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
  },
  inputFocused: { borderColor: colors.accent, borderWidth: stroke.regular },
  text: {
    flex: 1,
    ...inputType.emailInput,
    color: colors.textPrimary,
    padding: 0,
    outlineWidth: 0,
  },
});
