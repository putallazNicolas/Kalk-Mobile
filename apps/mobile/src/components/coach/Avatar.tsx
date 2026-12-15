import { StyleSheet, View } from 'react-native';

import { initials } from '../../lib/coach/inviteFormat';
import { colors, fonts, type ColorToken } from '../../theme';
import { Text } from '../Text';

/** Initials in a grey circle (design/S12 AcceptInvite 84, Mis profes 32). */
export function Avatar({
  name,
  size,
  fill = 'surfaceRaised',
}: {
  name: string;
  size: number;
  fill?: ColorToken;
}) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.circle,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: colors[fill] },
      ]}
    >
      <Text
        style={{
          fontFamily: fonts.display,
          fontSize: size * 0.4,
          lineHeight: size * 0.46,
          letterSpacing: size >= 60 ? 0.5 : 0,
        }}
      >
        {initials(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
});
