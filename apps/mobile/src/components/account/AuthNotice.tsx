import { StyleSheet, View } from 'react-native';

import { colors, radii, space } from '../../theme';
import { Icon } from '../icons';
import { PressableScale } from '../PressableScale';
import { Text } from '../Text';

interface AuthNoticeProps {
  text: string;
  /** "Reintentar". Without it the card is just the message. */
  actionLabel?: string;
  onAction?: () => void;
}

/** "Sin señal…" card with a yellow cloud and a retry (design/A2, A3). */
export function AuthNotice({ text, actionLabel, onAction }: AuthNoticeProps) {
  return (
    <View style={styles.card} accessibilityRole="alert">
      <Icon name="cloudOff" size={20} color="record" />
      <Text variant="authNote" color="textBody" style={styles.text}>
        {text}
      </Text>
      {actionLabel && onAction ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          onPress={onAction}
          hitSlop={8}
        >
          <Text variant="authNoteAction">{actionLabel}</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

/** Red line with a triangle: the error under a field or the code boxes. */
export function AuthInlineError({ text }: { text: string }) {
  return (
    <View style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <View style={styles.errorIcon}>
        <Icon name="alert" size={16} color="danger" />
      </View>
      <Text variant="authNote" color="danger" style={styles.text}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    paddingVertical: space.md,
    paddingHorizontal: 14,
    borderRadius: radii.xl - 4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.recordBorderFaint,
  },
  text: { flex: 1 },
  error: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  errorIcon: { paddingTop: 2 },
});
