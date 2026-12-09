import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { formatNumber } from '../../lib/format';
import { changesText, indicatorState } from '../../lib/account/syncStatus';
import { useSyncSnapshot } from '../../lib/sync/SyncProvider';
import { space } from '../../theme';
import { Icon } from '../icons';
import { Text } from '../Text';

import { SyncSheet } from './SyncSheet';

/**
 * SyncIndicator (design/A5, C-1a): 18 pt, top right of Hoy at the height of the wordmark. Only with
 * something pending (cloud with a slash and the count, grey) or an error (triangle, danger); with
 * everything uploaded there is nothing to see. A tap opens the SyncSheet. It is never mounted in
 * Entrenando, and Hoy hides it (`duringWorkout`) while a workout is in progress.
 */
export function SyncIndicator({ duringWorkout = false }: { duringWorkout?: boolean }) {
  const snapshot = useSyncSnapshot();
  const [open, setOpen] = useState(false);
  const state = indicatorState(snapshot, duringWorkout);
  if (!state) return null;
  const error = state.kind === 'error';
  const label = error
    ? 'No pudimos subir tus cambios. Ver detalle'
    : `${changesText(state.count)} sin subir. Ver detalle`;
  return (
    <View style={styles.root}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={{ top: 10, bottom: 10, left: 14, right: 14 }}
        onPress={() => setOpen(true)}
        style={styles.row}
      >
        <Icon
          name={error ? 'alert' : 'cloudOff'}
          size={18}
          color={error ? 'danger' : 'textSecondary'}
        />
        {error ? null : (
          <Text variant="syncCount" color="textSecondary">
            {formatNumber(state.count, 0)}
          </Text>
        )}
      </Pressable>
      <SyncSheet visible={open} onClose={() => setOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { height: 24, justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 1 },
});
