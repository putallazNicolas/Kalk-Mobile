import { StyleSheet, View } from 'react-native';

import type { WeekStatsData } from '../../lib/panel/students';
import { colors, radii, space } from '../../theme';
import { Text } from '../Text';

/** WeekStats (design/W2): who trained, who has been idle 7+ days, workouts not opened yet. */
export function WeekStats({ stats }: { stats: WeekStatsData }) {
  const pct = stats.total > 0 ? Math.round((stats.trained / stats.total) * 100) : 0;
  return (
    <View style={styles.row}>
      <View style={styles.card}>
        <Text variant="panelColumn" color="textSecondary">
          Entrenaron
        </Text>
        <View style={styles.value}>
          <Text variant="numXL" accessibilityLabel={`${stats.trained}`}>
            {stats.trained}
          </Text>
          <Text variant="bodyS" color="textBody">
            {`de ${stats.total} ${stats.total === 1 ? 'alumno' : 'alumnos'}`}
          </Text>
        </View>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${pct}%` }]} />
        </View>
      </View>
      <View style={styles.card}>
        <Text variant="panelColumn" color="textSecondary">
          Sin entrenar hace 7+ días
        </Text>
        <View style={styles.value}>
          <Text variant="numXL" color={stats.idleCount > 0 ? 'record' : 'textPrimary'}>
            {stats.idleCount}
          </Text>
          <Text variant="bodyS" color="textBody" numberOfLines={1} style={styles.flex}>
            {stats.idleCount > 0 ? stats.idleNames : 'Todos al día'}
          </Text>
        </View>
      </View>
      <View style={styles.card}>
        <Text variant="panelColumn" color="textSecondary">
          Entrenos sin mirar
        </Text>
        <View style={styles.value}>
          <Text variant="numXL">{stats.unseen}</Text>
          <Text variant="bodyS" color="textBody" numberOfLines={1} style={styles.flex}>
            {stats.unseen > 0 ? 'que todavía no abriste' : 'estás al día'}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md },
  card: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 16,
    paddingHorizontal: 18,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
    gap: space.sm,
  },
  flex: { flexShrink: 1 },
  value: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  track: {
    height: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.border,
    overflow: 'hidden',
  },
  fill: { height: 6, backgroundColor: colors.success },
});
