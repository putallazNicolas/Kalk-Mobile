import { StyleSheet, View } from 'react-native';

import { initialsOf } from '../../lib/coach/names';
import { colors, radii } from '../../theme';
import { Text } from '../Text';

/** Round initials of a person (S12 CoachBadge 26 pt, student rows 40 pt). */
export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.circle, { width: size, height: size }]}
    >
      <Text variant={size < 32 ? 'tagSmall' : 'numS'} color="textBody">
        {initialsOf(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
