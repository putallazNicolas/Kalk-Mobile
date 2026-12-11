import { StyleSheet, View } from 'react-native';

import { space } from '../../theme';
import { Icon } from '../icons';
import { Text } from '../Text';

import { Avatar } from './Avatar';

/**
 * «DE LUCÍA FERNÁNDEZ» with the coach's avatar and a lock (design/S12 CoachBadge, P7): marks a
 * program a coach wrote. Avatar 26, lock 14. A long name cuts at the end, the lock stays.
 */
export function CoachBadge({ name }: { name: string }) {
  return (
    <View style={styles.row} accessible accessibilityLabel={`De ${name}, solo lectura`}>
      <Avatar name={name} size={26} />
      <Text variant="label" color="textBody" numberOfLines={1} style={styles.name}>
        {`De ${name}`}
      </Text>
      <Icon name="lock" size={14} color="textSecondary" />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  name: { flexShrink: 1 },
});
