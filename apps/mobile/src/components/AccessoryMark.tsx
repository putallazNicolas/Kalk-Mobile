import { StyleSheet, View } from 'react-native';

import { colors, radii, stroke } from '../theme';

import { Text } from './Text';

/**
 * AccessoryMark (design/S9 §3, AC3): the accessories of a set in one outlined tag,
 * "STRAPS · CINTURÓN". 9.5 pt caps, 1 px textDisabled outline, as wide as its text.
 * Renders nothing without accessories.
 */
export function AccessoryMark({ names }: { names: string[] }) {
  if (names.length === 0) return null;
  return (
    <View style={styles.mark} accessibilityLabel={`Con ${names.join(' y ')}`}>
      <Text variant="accessoryMark" color="textBody" numberOfLines={1}>
        {names.join(' · ')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    alignSelf: 'flex-start',
    paddingVertical: 1,
    paddingHorizontal: 6,
    borderRadius: radii.badge,
    borderWidth: stroke.hairline,
    borderColor: colors.textDisabled,
  },
});
