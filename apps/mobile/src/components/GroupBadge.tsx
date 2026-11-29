import { StyleSheet, View } from 'react-native';

import { colors, radii } from '../theme';

import { Text } from './Text';

/** "A1", "B2"… (design/S8 GroupBadge): replaces the row number inside a group. Neutral here. */
export function GroupBadge({ label }: { label: string }) {
  return (
    <View style={styles.box}>
      <Text variant="groupBadge" color="textBody">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    width: 34,
    height: 26,
    borderRadius: radii.badge + 2,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
