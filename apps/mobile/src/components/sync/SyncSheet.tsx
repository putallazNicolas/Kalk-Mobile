import { useRouter } from 'expo-router';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatLastBackup, sheetCopy } from '../../lib/account/syncStatus';
import { useSyncEngine, useSyncSnapshot } from '../../lib/sync/SyncProvider';
import { colors, radii, space, stroke } from '../../theme';
import { AuthButton } from '../account/AuthButton';
import { Icon } from '../icons';
import { Text } from '../Text';

interface SyncSheetProps {
  visible: boolean;
  onClose: () => void;
}

/** SyncSheet (design/A5 phone 3): what the indicator of Hoy means, "Reintentar ahora" and the way to Cuenta. */
export function SyncSheet({ visible, onClose }: SyncSheetProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Body onClose={onClose} />
    </Modal>
  );
}

function Body({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const engine = useSyncEngine();
  const snapshot = useSyncSnapshot();
  const insets = useSafeAreaInsets();
  const copy = sheetCopy(snapshot);
  const error = snapshot.status === 'error';
  return (
    <View style={styles.root}>
      <Pressable style={styles.scrim} accessibilityLabel="Cerrar" onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, space.lg) + 6 }]}>
        <View style={styles.handle} />
        <View style={styles.titleRow}>
          <Icon
            name={error ? 'alert' : 'cloudOff'}
            size={22}
            color={error ? 'danger' : 'textSecondary'}
          />
          <Text
            variant="sheetTitle"
            style={styles.title}
            numberOfLines={2}
            accessibilityRole="header"
          >
            {copy.title}
          </Text>
        </View>
        <Text variant="authBody" color="textBody">
          {copy.body}
        </Text>
        {snapshot.lastBackupAt ? (
          <Text variant="authHint" color="textTertiary">
            {`Último respaldo completo: ${formatLastBackup(snapshot.lastBackupAt)}.`}
          </Text>
        ) : null}
        <View style={styles.actions}>
          <AuthButton
            title={copy.action}
            onPress={() => {
              void engine.syncNow().catch(() => undefined);
              onClose();
            }}
          />
          <Pressable
            accessibilityRole="button"
            style={styles.detail}
            onPress={() => {
              onClose();
              router.push('/cuenta');
            }}
          >
            <Text variant="authLinkS" color="textBody">
              Ver detalle en Cuenta
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrim },
  sheet: {
    paddingHorizontal: space.xl,
    paddingTop: space.sm,
    gap: 14,
    backgroundColor: colors.surfaceRaised,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    borderWidth: stroke.hairline,
    borderColor: colors.borderRaised,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 5,
    borderRadius: radii.xs,
    backgroundColor: colors.borderStrong,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 2, marginTop: space.xs },
  title: { flex: 1 },
  actions: { gap: space.sm + 2, marginTop: space.xs },
  detail: { height: 44, alignItems: 'center', justifyContent: 'center' },
});
