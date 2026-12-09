import { StyleSheet, View } from 'react-native';

import { FREE_WORKOUTS_WITHOUT_ACCOUNT } from '@gym/core';

import { colors, radii, space, stroke } from '../../theme';
import { Icon } from '../icons';
import { PressableScale } from '../PressableScale';
import { Text } from '../Text';

/** GuestAllowance (design/S11, A7): the calm line in Hoy with the workouts left and "Crear cuenta". */
export function GuestAllowance({ remaining, onPress }: { remaining: number; onPress: () => void }) {
  const total = FREE_WORKOUTS_WITHOUT_ACCOUNT;
  const label =
    remaining > 0
      ? `Sin cuenta, te ${remaining === 1 ? 'queda' : 'quedan'} ${remaining} de ${total} entrenos`
      : `Usaste tus ${total} entrenos sin cuenta`;
  return (
    <View style={styles.row}>
      {/* Left to right: the used ones are grey, the ones left are orange. */}
      <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no">
        {Array.from({ length: total }, (_, i) => (
          <View
            key={i}
            style={[styles.dot, i >= total - remaining ? styles.dotLeft : styles.dotUsed]}
          />
        ))}
      </View>
      <Text variant="bodyS" style={styles.text} accessibilityLabel={label}>
        {remaining > 0 ? (
          <>
            {'Sin cuenta · te '}
            {remaining === 1 ? 'queda ' : 'quedan '}
            <Text variant="marginNum">{remaining}</Text>
            {` de ${total} entrenos`}
          </>
        ) : (
          `Usaste tus ${total} entrenos sin cuenta`
        )}
      </Text>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="Crear cuenta"
        onPress={onPress}
        style={styles.action}
      >
        <Text variant="marginButton">Crear cuenta</Text>
        <Icon name="chevron" size={16} strokeWidth={2.6} />
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 48,
    paddingLeft: 14,
    paddingRight: 6,
    borderRadius: radii.lg - 2,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
  },
  dots: { flexDirection: 'row', gap: space.xs },
  dot: { width: 8, height: 8, borderRadius: radii.xs * 2 },
  dotUsed: { backgroundColor: colors.borderStrong },
  dotLeft: { backgroundColor: colors.accent },
  text: { flex: 1 },
  action: {
    height: 36,
    paddingHorizontal: space.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
});
