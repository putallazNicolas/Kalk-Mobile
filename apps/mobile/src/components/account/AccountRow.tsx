import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { colors, radii, space, stroke } from '../../theme';
import { PressableScale } from '../PressableScale';
import { Text } from '../Text';

interface AccountRowProps {
  title: ReactNode;
  detail?: string;
  /** Red title (borrar cuenta). */
  danger?: boolean;
  /** Trailing element (icon or small button). */
  trailing?: ReactNode;
  onPress?: () => void;
  /** First row of a card has no top rule. */
  divider?: boolean;
  accessibilityLabel?: string;
}

/** A row of the Cuenta cards (design/A6): title 16 / 600, optional grey detail, hairline between rows. */
export function AccountRow({
  title,
  detail,
  danger,
  trailing,
  onPress,
  divider,
  accessibilityLabel,
}: AccountRowProps) {
  const content = (
    <View style={[styles.row, divider && styles.divider]}>
      <View style={styles.texts}>
        {typeof title === 'string' ? (
          <Text
            variant="accountRowTitle"
            color={danger ? 'danger' : 'textPrimary'}
            numberOfLines={2}
          >
            {title}
          </Text>
        ) : (
          title
        )}
        {detail ? (
          <Text variant="accountRowDetail" color="textSecondary">
            {detail}
          </Text>
        ) : null}
      </View>
      {trailing}
    </View>
  );
  if (!onPress) return content;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (typeof title === 'string' ? title : undefined)}
      onPress={onPress}
    >
      {content}
    </PressableScale>
  );
}

/** Rounded surface that groups rows. */
export function AccountCard({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radii.lg, overflow: 'hidden' },
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  divider: { borderTopWidth: stroke.hairline, borderTopColor: colors.divider },
  texts: { flex: 1, gap: 2 },
});
