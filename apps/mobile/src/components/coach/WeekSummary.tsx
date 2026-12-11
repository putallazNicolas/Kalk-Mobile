import { StyleSheet, View } from 'react-native';

import { colors, radii, space } from '../../theme';
import { Text } from '../Text';

/** «ESTA SEMANA · 8 de 12 alumnos entrenaron» with a green bar (design/S12 P4 WeekSummary). */
export function WeekSummary({ trained, total }: { trained: number; total: number }) {
  const fraction = total > 0 ? trained / total : 0;
  return (
    <View
      style={styles.card}
      accessible
      accessibilityLabel={`Esta semana: ${trained} de ${total} alumnos entrenaron`}
    >
      <Text variant="label">ESTA SEMANA</Text>
      <Text variant="bodyM" color="textBody">
        <Text variant="numM">{trained}</Text>
        {` de ${total} ${total === 1 ? 'alumno entrenó' : 'alumnos entrenaron'}`}
      </Text>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.round(fraction * 100)}%` }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: space.lg - 2,
    gap: space.sm,
    marginBottom: space.md,
  },
  track: {
    height: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.fillFaint,
    overflow: 'hidden',
  },
  fill: { height: 6, borderRadius: radii.pill, backgroundColor: colors.success },
});
