import type { CoachInvite } from '@gym/core';
import { StyleSheet, View } from 'react-native';

import { expiresIn, inviteView } from '../../lib/coach/inviteFormat';
import { colors, radii, space, stroke } from '../../theme';
import { PressableScale } from '../PressableScale';
import { SwipeToDelete } from '../SwipeToDelete';
import { Text } from '../Text';

import { StatusPill } from './StatusPill';

interface InviteListProps {
  invites: CoachInvite[];
  nowMs: number;
  onRenew: (invite: CoachInvite) => void;
  onCancel: (invite: CoachInvite) => void;
  /** Id of the invite being renewed (its button is busy). */
  busyId?: string | null;
  /** On the computer there is no swiping: a pending invite gets a «Cancelar» button instead. */
  cancelButton?: boolean;
}

/** InviteList (design/S12 P2): one card, a row per invite; a pending one is cancelled by swiping. */
export function InviteList({
  invites,
  nowMs,
  onRenew,
  onCancel,
  busyId,
  cancelButton = false,
}: InviteListProps) {
  return (
    <View style={styles.card}>
      {invites.map((invite, index) => (
        <InviteRow
          key={invite.id}
          invite={invite}
          nowMs={nowMs}
          first={index === 0}
          busy={busyId === invite.id}
          cancelButton={cancelButton}
          onRenew={() => onRenew(invite)}
          onCancel={() => onCancel(invite)}
        />
      ))}
    </View>
  );
}

function InviteRow({
  invite,
  nowMs,
  first,
  busy,
  cancelButton,
  onRenew,
  onCancel,
}: {
  invite: CoachInvite;
  nowMs: number;
  first: boolean;
  busy: boolean;
  cancelButton: boolean;
  onRenew: () => void;
  onCancel: () => void;
}) {
  const view = inviteView(invite, nowMs);
  const left = view === 'pending' ? expiresIn(invite.expiresAt, nowMs) : null;
  const name = invite.label?.trim() || 'Sin nombre';
  const row = (
    <View
      style={[styles.row, !first && styles.divider]}
      accessible
      accessibilityLabel={`${name}, ${invite.code}, ${view === 'pending' ? 'pendiente' : view === 'accepted' ? 'aceptada' : view === 'expired' ? 'vencida' : 'cancelada'}`}
      accessibilityActions={
        view === 'pending' ? [{ name: 'cancel', label: 'Cancelar invitación' }] : undefined
      }
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'cancel') onCancel();
      }}
    >
      <View style={styles.texts}>
        <Text variant="bodyStrong" numberOfLines={1} ellipsizeMode="tail">
          {name}
        </Text>
        <View style={styles.meta}>
          <Text variant="numXS" color="textSecondary">
            {invite.code}
          </Text>
          <StatusPill view={view} {...(left ? { detail: `vence en ${left}` } : {})} />
        </View>
      </View>
      {view === 'expired' || view === 'cancelled' ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`Renovar la invitación de ${name}`}
          disabled={busy}
          onPress={onRenew}
          style={styles.renew}
        >
          <Text variant="buttonS">Renovar</Text>
        </PressableScale>
      ) : null}
      {view === 'pending' && cancelButton ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`Cancelar la invitación de ${name}`}
          onPress={onCancel}
          style={styles.renew}
        >
          <Text variant="buttonS">Cancelar</Text>
        </PressableScale>
      ) : null}
    </View>
  );
  if (view !== 'pending' || cancelButton) return row;
  return (
    <SwipeToDelete actionLabel="Cancelar" radius={0} onDelete={onCancel}>
      <View style={styles.opaque}>{row}</View>
    </SwipeToDelete>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radii.lg, overflow: 'hidden' },
  opaque: { backgroundColor: colors.surface },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: 14,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
  },
  divider: { borderTopWidth: stroke.hairline, borderTopColor: colors.divider },
  texts: { flex: 1, gap: 5 },
  meta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm },
  renew: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
