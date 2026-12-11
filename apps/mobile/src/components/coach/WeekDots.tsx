import { StyleSheet, View } from 'react-native';

import { colors, radii } from '../../theme';

const DOT = 10;
const MAX_DOTS = 7;

/** The week as small squares (design/P4): green = done, grey = still to do; at most 7 are drawn. */
export function WeekDots({ done, target }: { done: number; target: number }) {
  const total = Math.min(MAX_DOTS, Math.max(target, 0));
  return (
    <View
      style={styles.row}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {Array.from({ length: total }, (_, i) => (
        <View key={i} style={[styles.dot, i < done && styles.done]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 3 },
  dot: { width: DOT, height: DOT, borderRadius: radii.xs, backgroundColor: colors.fillFaint },
  done: { backgroundColor: colors.success },
});
