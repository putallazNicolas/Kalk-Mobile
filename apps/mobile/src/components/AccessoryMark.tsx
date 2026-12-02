import { StyleSheet, View } from 'react-native';

import { colors, radii, stroke } from '../theme';

import { Text } from './Text';

/**
 * "STRAPS · CINTURÓN" (design/S9 AccessoryMark): one outlined tag under ANTERIOR in Entrenando,
 * and in the results screens. Renders nothing for [].
 */
export function AccessoryMark({ names }: { names: string[] }) {
  if (names.length === 0) return null;
  const label = names.join(' · ');
  return (
    <View style={styles.mark} accessibilityLabel={`Con ${names.join(' y ')}`}>
      <Text variant="accessoryMark" color="textBody" numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    // The design's 1 px outline is inset (box-shadow) over a 1 × 6 padding: a 1 pt border plus
    // 0 × 5 padding draws the same box.
    paddingHorizontal: 5,
    borderRadius: radii.badge,
    borderWidth: stroke.hairline,
    borderColor: colors.textDisabled,
  },
});
