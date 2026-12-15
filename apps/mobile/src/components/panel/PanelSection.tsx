import { Redirect, type Href } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { usePanelMode } from '../../lib/panel/mode';
import { colors, space } from '../../theme';
import { Text } from '../Text';

/**
 * Body of a panel route that the next PRs fill (alumnos W2/W3, programas W4, invitaciones). Outside
 * the panel these routes do not exist: the phone app goes to `fallback`.
 */
export function PanelSection({
  eyebrow,
  title,
  fallback,
}: {
  eyebrow: string;
  title: string;
  fallback: Href;
}) {
  if (usePanelMode() !== 'panel') return <Redirect href={fallback} />;
  return (
    <View style={styles.root} accessibilityLabel={title}>
      <Text variant="panelEyebrow" color="textSecondary">
        {eyebrow}
      </Text>
      <Text variant="displayXL" accessibilityRole="header">
        {title}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingVertical: 28,
    paddingHorizontal: 36,
    gap: space.sm - 2,
    backgroundColor: colors.background,
  },
});
