import { StyleSheet, View } from 'react-native';

import { space } from '../../theme';
import { Icon } from '../icons';
import { Text } from '../Text';

/**
 * "LA ÚLTIMA VEZ" (design/S10 LastTimeNote): today's note of the last finished session of this
 * exercise, read-only, one line in italics under the PinnedNote.
 */
export function LastTimeNote({ note }: { note: string }) {
  return (
    <View
      accessible
      accessibilityLabel={`La última vez: ${note}`}
      style={styles.row}
      testID="last-time-note"
    >
      <Icon name="history" size={14} color="textTertiary" />
      <Text variant="tagSmall" color="textTertiary">
        La última vez
      </Text>
      <Text
        variant="caption"
        color="textBody"
        numberOfLines={1}
        ellipsizeMode="tail"
        style={styles.text}
      >
        {note}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm - 2,
    paddingHorizontal: space.md - 2,
    paddingBottom: space.sm,
  },
  text: { flex: 1, minWidth: 0, fontStyle: 'italic' },
});
