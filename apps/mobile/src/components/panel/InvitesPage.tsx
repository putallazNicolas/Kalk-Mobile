import { useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { sidebarCompact } from '../../lib/panel/mode';
import { useInvites } from '../../lib/coach/useInvites';
import { notifyCountersChanged } from '../../lib/panel/countersBus';
import { useNow } from '../../lib/useNow';
import { colors, space } from '../../theme';
import { PanelEmpty } from './PanelEmpty';
import { Button } from '../Button';
import { InviteList } from '../coach/InviteList';
import { ErrorState } from '../ErrorState';
import { LoadingState } from '../LoadingState';
import { Text } from '../Text';

import { InviteDialog } from './InviteDialog';

/** Invitaciones of the panel: P2's InviteList as a page, cancelling with a button (no swipe). */
export function InvitesPage() {
  const { width } = useWindowDimensions();
  const compact = sidebarCompact(width);
  const now = useNow(60_000);
  const invites = useInvites();
  const [inviting, setInviting] = useState(false);
  const list = invites.invites;

  if (!list) {
    if (invites.loading && !invites.failure) return <LoadingState />;
    return (
      <ErrorState
        message={
          invites.failure === 'offline'
            ? 'Sin señal. Las invitaciones se bajan de internet; probá cuando vuelva.'
            : 'No pudimos cargar tus invitaciones.'
        }
        onRetry={invites.reload}
      />
    );
  }

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[styles.content, compact && styles.contentCompact]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <View style={styles.titles}>
          <Text variant="panelEyebrow" color="textSecondary">
            Tus alumnos
          </Text>
          <Text variant="panelPageTitle" accessibilityRole="header">
            Invitaciones
          </Text>
        </View>
        <Button
          size="sm"
          icon="add"
          title="Invitar alumno"
          fullWidth={false}
          onPress={() => setInviting(true)}
        />
      </View>
      {list.length > 0 ? (
        <>
          <InviteList
            nowMs={now}
            invites={list}
            busyId={invites.busyId}
            cancelButton
            onRenew={(i) => void invites.renew(i).then(notifyCountersChanged)}
            onCancel={(i) => void invites.cancel(i).then(notifyCountersChanged)}
          />
          <Text variant="hint" color="textTertiary">
            Al vencer, el código deja de servir; «Renovar» genera uno nuevo para la misma persona.
          </Text>
        </>
      ) : (
        <PanelEmpty
          icon="link"
          title="No hay invitaciones"
          text="Generá un código o un link y mandáselo a tu alumno. Las que hagas aparecen acá."
          actions={[{ title: 'Invitar alumno', icon: 'add', onPress: () => setInviting(true) }]}
        />
      )}
      {invites.actionFailure ? (
        <Text variant="authNote" color="danger">
          {invites.actionFailure === 'offline'
            ? 'Sin señal: no se pudo hacer. Probá cuando vuelva.'
            : 'No pudimos hacerlo. Probá de nuevo.'}
        </Text>
      ) : null}
      {inviting ? (
        <InviteDialog
          onClose={() => {
            setInviting(false);
            invites.reload();
          }}
        />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { paddingVertical: 28, paddingHorizontal: 36, gap: 20, maxWidth: 900 },
  contentCompact: { paddingVertical: 22, paddingHorizontal: 24 },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 20,
  },
  titles: { gap: 6, flexShrink: 1 },
});
