import { StyleSheet, View } from 'react-native';

import { colors, space } from '../../theme';
import { KalkWordmark } from '../brand/KalkWordmark';
import { Text } from '../Text';

/** The panel on a narrow browser (design/S13 §2, W5 text adapted to the coach): the app is the phone one. */
export function PanelPhoneNotice() {
  return (
    <View style={styles.root}>
      <View style={styles.card}>
        <KalkWordmark height={30} />
        <Text variant="displayL" style={styles.center} accessibilityRole="header">
          Tu Kalk está en el teléfono
        </Text>
        <Text variant="authLead" color="textBody" style={styles.center}>
          El panel está pensado para la compu; en el teléfono usá la app.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.lg,
    backgroundColor: colors.background,
  },
  card: { width: '100%', maxWidth: 560, alignItems: 'center', gap: space.md + 2 },
  center: { textAlign: 'center' },
});
