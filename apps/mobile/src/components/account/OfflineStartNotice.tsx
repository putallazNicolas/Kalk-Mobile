import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, elevation, radii, space, stroke } from '../../theme';
import { toastTop } from '../Toast';
import { Icon } from '../icons';
import { Text } from '../Text';

/** Seconds it stays (design/A7 phone 4: "se va solo a los 4 segundos"). */
export const OFFLINE_NOTICE_MS = 4000;

/**
 * "Sin señal: entrenás igual." (design/A7 phone 4): once, over Entrenando, when the 4th workout
 * starts with no signal. Mount it once; it removes itself after 4 s.
 */
export function OfflineStartNotice() {
  const insets = useSafeAreaInsets();
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), OFFLINE_NOTICE_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!visible) return null;
  return (
    <View
      pointerEvents="none"
      style={[styles.layer, { top: toastTop(insets.top) }]}
      accessibilityLiveRegion="polite"
    >
      <View style={styles.card}>
        <Icon name="cloudOff" size={20} color="record" />
        <Text variant="authNote" color="textBody" style={styles.text}>
          <Text variant="authNoteBold" color="textPrimary">
            Sin señal: entrenás igual.
          </Text>
          {' Te pedimos la cuenta cuando vuelva.'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: space.lg, right: space.lg, zIndex: 10 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    paddingVertical: space.md,
    paddingHorizontal: 14,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceRaised,
    borderWidth: stroke.hairline,
    borderColor: colors.borderRaised,
    ...elevation.floating,
  },
  text: { flex: 1 },
});
