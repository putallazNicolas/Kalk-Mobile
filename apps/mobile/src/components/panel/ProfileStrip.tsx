import { StyleSheet, View } from 'react-native';

import { colors, radii } from '../../theme';
import { Text } from '../Text';

export interface StripNumber {
  label: string;
  value: string;
}

/** The strip under the header (design/W3): the program and three numbers, one card with dividers. */
export function ProfileStrip({
  program,
  numbers,
}: {
  /** null: no program of the coach's yet. */
  program: { name: string; line: string } | null;
  numbers: StripNumber[];
}) {
  return (
    <View style={styles.card}>
      <View style={[styles.cell, styles.program]}>
        <Text variant="label">PROGRAMA</Text>
        <Text variant="displayM" numberOfLines={1}>
          {program ? program.name : 'Sin programa'}
        </Text>
        <Text variant="caption" color="textSecondary" numberOfLines={1}>
          {program ? program.line : 'Todavía no le asignaste uno.'}
        </Text>
      </View>
      {numbers.map((n) => (
        <View key={n.label} style={[styles.cell, styles.divided]}>
          <View accessible accessibilityLabel={`${n.label}: ${n.value}`} style={styles.number}>
            <Text variant="label" numberOfLines={1}>
              {n.label}
            </Text>
            <Text variant="numL" numberOfLines={1}>
              {n.value}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radii.xl },
  cell: { flex: 1, minWidth: 0, paddingVertical: 16, paddingHorizontal: 18, gap: 4 },
  program: { flex: 1.4 },
  divided: { borderLeftWidth: 1, borderLeftColor: colors.divider },
  number: { gap: 6 },
});
