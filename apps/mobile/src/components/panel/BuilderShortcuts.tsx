import { StyleSheet, View } from 'react-native';

import { colors, radii, space } from '../../theme';
import { Text } from '../Text';

const KEYS: { keys: string[]; label: string }[] = [
  { keys: ['Tab'], label: 'siguiente celda' },
  { keys: ['Enter'], label: 'abajo' },
  { keys: ['⌘', 'C', '⌘', 'V'], label: 'copiar y pegar ejercicio o día, entre días' },
  { keys: ['⌘', 'D'], label: 'duplicar' },
  { keys: ['N'], label: 'ejercicio nuevo' },
  { keys: ['⌘', 'Z'], label: 'deshacer' },
];

/** The bar under the grid (design/W4); hidden on a tablet. */
export function BuilderShortcuts() {
  return (
    <View style={styles.bar} accessibilityLabel="Atajos del teclado">
      {KEYS.map((k) => (
        <View key={k.label} style={styles.group}>
          {k.keys.map((key, i) => (
            <Text key={`${key}${i}`} variant="panelKey" style={styles.key}>
              {` ${key} `}
            </Text>
          ))}
          <Text variant="caption" color="textSecondary">
            {k.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.lg,
    paddingTop: space.md,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  group: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  key: { backgroundColor: colors.border, borderRadius: radii.badge, overflow: 'hidden' },
});
