import { Pressable, StyleSheet, View } from 'react-native';

import { colors, space } from '../../theme';
import { Icon } from '../icons';
import { Text } from '../Text';

/**
 * «Sin conexión» (design/W5): full width above the sidebar and the page. The panel is always online, so
 * it says clearly that what is on screen is the last thing loaded and that writing needs internet.
 */
export function OfflineBanner({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={styles.root} accessibilityRole="alert">
      <Icon name="cloudOff" size={20} color="record" />
      <Text variant="authRowTitle">
        Sin conexión.
      </Text>
      <Text variant="authNote" color="textBody" style={styles.text} numberOfLines={2}>
        Mostramos lo último que cargó. Para asignar, comentar o guardar cambios hace falta internet.
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Reintentar" onPress={onRetry}>
        <Text variant="authRowTitle">Reintentar</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    minHeight: 44,
    paddingHorizontal: space.lg + 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    backgroundColor: colors.recordMuted,
    borderBottomWidth: 1,
    borderBottomColor: colors.recordBorderFaint,
  },
  text: { flex: 1, minWidth: 0 },
});
