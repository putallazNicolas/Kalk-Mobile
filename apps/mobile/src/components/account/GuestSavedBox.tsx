import { StyleSheet, View } from 'react-native';

import { FREE_WORKOUTS_WITHOUT_ACCOUNT } from '@gym/core';

import { colors, radii, space, stroke } from '../../theme';
import { Icon } from '../icons';
import { PressableScale } from '../PressableScale';
import { Text } from '../Text';

/** The box of the Resumen (design/A7 phone 2): it stayed in this phone, how many are left, "Crear cuenta". */
export function GuestSavedBox({
  remaining,
  onCreateAccount,
}: {
  remaining: number;
  onCreateAccount: () => void;
}) {
  const left =
    remaining > 0
      ? `Te ${remaining === 1 ? 'queda 1 entreno' : `quedan ${remaining} entrenos`} sin cuenta.`
      : `Usaste tus ${FREE_WORKOUTS_WITHOUT_ACCOUNT} entrenos sin cuenta.`;
  return (
    <View style={styles.box}>
      <View style={styles.title}>
        <Icon name="cloudOff" size={18} color="textSecondary" />
        <Text variant="authRowTitle">Quedó guardado en este teléfono</Text>
      </View>
      <Text variant="bodyS">{`${left} Con una cuenta, este y los próximos se respaldan.`}</Text>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="Crear cuenta"
        onPress={onCreateAccount}
        style={styles.button}
      >
        <Text variant="marginButton">Crear cuenta</Text>
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    padding: space.md + 2,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
    gap: space.sm + 2,
  },
  title: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  button: {
    height: 44,
    borderRadius: radii.lg,
    borderWidth: stroke.regular,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
