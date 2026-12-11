import { StyleSheet, View } from 'react-native';

import { INVITE_VIEW_LABEL, type InviteView } from '../../lib/coach/inviteFormat';
import { colors, radii, space } from '../../theme';
import { Text } from '../Text';

const TONE = {
  pending: { fg: 'record', bg: colors.recordMuted },
  accepted: { fg: 'success', bg: colors.successMuted },
  expired: { fg: 'danger', bg: colors.dangerMuted },
  cancelled: { fg: 'textSecondary', bg: colors.fillFaint },
  rejected: { fg: 'textSecondary', bg: colors.fillFaint },
} as const;

/** StatusPill (design/S12): «Pendiente · vence en 18 h», «Aceptada», «Vencida», «Cancelada». */
export function StatusPill({ view, detail }: { view: InviteView; detail?: string }) {
  const tone = TONE[view];
  return (
    <View style={[styles.pill, { backgroundColor: tone.bg }]}>
      <Text variant="pill" color={tone.fg} numberOfLines={1}>
        {detail ? `${INVITE_VIEW_LABEL[view]} · ${detail}` : INVITE_VIEW_LABEL[view]}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'flex-start',
    paddingHorizontal: space.sm + 2,
    paddingVertical: 3,
    borderRadius: radii.sm - 1,
  },
});
