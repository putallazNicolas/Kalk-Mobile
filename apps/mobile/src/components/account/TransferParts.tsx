import { StyleSheet, View } from 'react-native';

import type { RowState, TransferRow } from '../../lib/sync/transfer';
import { colors, radii, space, stroke } from '../../theme';
import { Icon, type IconName } from '../icons';
import { Text } from '../Text';

/** The 56 pt square with the cloud (design/A4): orange, or yellow with no signal. */
export function TransferIcon({ name, paused }: { name: IconName; paused: boolean }) {
  return (
    <View style={styles.iconBox} accessibilityElementsHidden importantForAccessibility="no">
      <Icon name={name} size={28} color={paused ? 'record' : 'accent'} strokeWidth={2.2} />
    </View>
  );
}

/** The big number and "de 142 entrenos" (design/A4): 64 and 24 Barlow Condensed. */
export function TransferCounter({ current, total }: { current: number; total: number }) {
  return (
    <View
      style={styles.counter}
      accessible
      accessibilityLabel={`${current} de ${total} entrenos`}
      accessibilityLiveRegion="polite"
    >
      <Text variant="transferNum">{current}</Text>
      <Text variant="transferOf" color="textSecondary" numberOfLines={1} style={styles.counterOf}>
        {`de ${total} entrenos`}
      </Text>
    </View>
  );
}

/** The 10 pt bar: orange, yellow and still with no signal, green when done. */
export function TransferBar({
  progress,
  tone,
}: {
  progress: number;
  tone: 'accent' | 'paused' | 'done';
}) {
  const fill = tone === 'done' ? colors.success : tone === 'paused' ? colors.record : colors.accent;
  return (
    <View
      style={styles.track}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
    >
      <View
        style={[styles.fill, { width: `${Math.round(progress * 100)}%`, backgroundColor: fill }]}
      />
    </View>
  );
}

function Marker({ state, paused }: { state: RowState; paused: boolean }) {
  if (state === 'done')
    return (
      <View style={[styles.marker, styles.markerDone]}>
        <Icon name="check" size={13} color="onAccent" strokeWidth={3.4} />
      </View>
    );
  return (
    <View
      style={[
        styles.marker,
        state === 'active'
          ? [styles.ringActive, { borderColor: paused ? colors.record : colors.accent }]
          : styles.ringPending,
      ]}
    />
  );
}

/** The list of what is moving (design/A4): Rutinas, Entrenos, Notas… with its state. */
export function TransferList({ rows, paused }: { rows: TransferRow[]; paused: boolean }) {
  return (
    <View style={styles.list}>
      {rows.map((row, i) => (
        <View key={row.label} style={[styles.row, i > 0 && styles.rowBorder]}>
          <Marker state={row.state} paused={paused} />
          <Text variant="authRowTitleSemi" style={styles.rowLabel} numberOfLines={2}>
            {row.label}
          </Text>
          {row.check ? (
            <Icon name="check" size={18} color="textSecondary" strokeWidth={2.6} />
          ) : row.value ? (
            <Text variant="transferValue" color="textBody" numberOfLines={1}>
              {row.value}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const MARKER = 22;

const styles = StyleSheet.create({
  iconBox: {
    width: 56,
    height: 56,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  counter: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  counterOf: { flexShrink: 1 },
  track: {
    height: 10,
    borderRadius: radii.badge,
    backgroundColor: colors.surfaceRaised,
    overflow: 'hidden',
  },
  fill: { height: '100%', borderRadius: radii.badge },
  list: { borderRadius: radii.lg, backgroundColor: colors.surface, overflow: 'hidden' },
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: 14,
  },
  rowBorder: { borderTopWidth: stroke.hairline, borderTopColor: colors.divider },
  rowLabel: { flex: 1 },
  marker: { width: MARKER, height: MARKER, borderRadius: radii.pill },
  markerDone: { backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center' },
  ringActive: { borderWidth: 2.5 },
  ringPending: { borderWidth: stroke.thick, borderColor: colors.borderStrong },
});
