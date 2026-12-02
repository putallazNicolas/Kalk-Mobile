import { StyleSheet, View } from 'react-native';

import { space } from '../theme';

import { Icon } from './icons';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

interface SwipeHintProps {
  text: string;
  onDismiss: () => void;
  /** Next to a section title (Hoy): 18 pt icon and 12 pt text, no padding. */
  compact?: boolean;
}

/** "Deslizá…" hint with a ✕ (design/S9 SwipeHint, AC4). Gone for good at the first swipe or ✕. */
export function SwipeHint({ text, onDismiss, compact = false }: SwipeHintProps) {
  return (
    <View style={[styles.row, compact ? styles.compact : styles.padded]}>
      <Icon name="swipeLeft" size={compact ? 18 : 20} color="textSecondary" />
      <Text
        variant={compact ? 'hintCompact' : 'hint'}
        color="textSecondary"
        style={compact ? styles.textCompact : styles.textNormal}
      >
        {text}
      </Text>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="Ocultar pista"
        onPress={onDismiss}
        hitSlop={8}
        style={styles.close}
      >
        <Icon name="close" size={14} color="textDisabled" strokeWidth={2.4} />
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  padded: { paddingHorizontal: space.xs + 2, paddingTop: space.xs + 2, paddingBottom: 2 },
  compact: { flexShrink: 1, gap: 6 },
  textNormal: { flex: 1 },
  textCompact: { flexShrink: 1 },
  close: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
});
