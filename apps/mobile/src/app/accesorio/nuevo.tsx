import { ACCESSORY_NAME_MAX_LENGTH } from '@gym/core';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, SheetGrabber, Text } from '../../components';
import { useRepositories } from '../../data/DataProvider';
import { haptics } from '../../lib/haptics';
import { useKeyboardHeight } from '../../lib/useKeyboardHeight';
import { colors, inputType, radii, space, stroke } from '../../theme';

const DUPLICATE = 'Ya tenés un accesorio con ese nombre.';

/**
 * CreateAccessorySheet (design/AC1, S9 §3): a name of up to 14 letters and «Crear». Repeated
 * names (without case) are rejected inline. The new accessory comes ticked (isVisible).
 */
export default function CreateAccessorySheet() {
  const repos = useRepositories();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const trimmed = name.trim();

  async function create() {
    if (trimmed.length === 0 || saving) return;
    setSaving(true);
    try {
      const existing = await repos.accessories.list();
      const key = trimmed.toLocaleLowerCase('es');
      if (existing.some((a) => a.name.trim().toLocaleLowerCase('es') === key)) {
        haptics.warning();
        setError(DUPLICATE);
        return;
      }
      await repos.accessories.create({ name: trimmed });
      haptics.success();
      if (router.canGoBack()) router.back();
      else router.replace('/perfil');
    } catch (e) {
      haptics.warning();
      setError(e instanceof Error ? e.message : 'No se pudo crear. Probá de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.sheet}>
      <SheetGrabber />
      <View style={styles.body}>
        <Text variant="sheetTitle" accessibilityRole="header">
          Crear accesorio
        </Text>
        <TextInput
          value={name}
          onChangeText={(t) => {
            setName(t);
            setError(undefined);
          }}
          placeholder="Ej.: Banda elástica"
          placeholderTextColor={colors.textDisabled}
          selectionColor={colors.accent}
          accessibilityLabel="Nombre del accesorio"
          maxLength={ACCESSORY_NAME_MAX_LENGTH}
          autoCapitalize="sentences"
          autoFocus
          returnKeyType="done"
          onSubmitEditing={() => void create()}
          style={[styles.input, error ? styles.inputError : null]}
        />
        {error ? (
          <Text variant="hint" color="danger" accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : (
          <Text variant="hint" color="textTertiary">
            Hasta {ACCESSORY_NAME_MAX_LENGTH} letras: es lo que entra en el botón.
          </Text>
        )}
      </View>
      <View
        style={[
          styles.footer,
          { paddingBottom: keyboard > 0 ? keyboard + space.sm : Math.max(insets.bottom, space.lg) },
        ]}
      >
        <Button
          title="Crear"
          size="lg"
          disabled={trimmed.length === 0}
          loading={saving}
          onPress={() => void create()}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.surfaceRaised },
  body: { paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.md },
  input: {
    ...inputType.bodyInput,
    height: 52,
    paddingHorizontal: 14,
    borderRadius: radii.lg - 2,
    backgroundColor: colors.background,
    borderWidth: stroke.thick,
    borderColor: colors.accent,
    color: colors.textPrimary,
  },
  inputError: { borderColor: colors.danger },
  footer: { marginTop: 'auto', paddingHorizontal: space.lg },
});
