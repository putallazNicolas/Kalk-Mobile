import type { TrackingType } from '@gym/core';
import { StyleSheet, View } from 'react-native';

import { space } from '../theme';

import { SegmentedControl, type SegmentOption } from './SegmentedControl';
import { Switch } from './Switch';
import { Text } from './Text';

const OPTIONS: SegmentOption<TrackingType>[] = [
  { value: 'reps', label: 'Repeticiones' },
  { value: 'time', label: 'Tiempo' },
];

interface TrackingTypeControlProps {
  trackingType: TrackingType;
  usesLoad: boolean;
  onChange: (next: { trackingType: TrackingType; usesLoad: boolean }) => void;
}

/**
 * How an exercise is logged (design/S7 §2): "Repeticiones" / "Tiempo", and with "Tiempo" the
 * "Suma peso" switch. "Reps" always has the KG column, so its switch never shows.
 */
export function TrackingTypeControl({
  trackingType,
  usesLoad,
  onChange,
}: TrackingTypeControlProps) {
  return (
    <View style={styles.root}>
      <SegmentedControl
        variant="mode"
        accessibilityLabel="Cómo se registra"
        options={OPTIONS}
        value={trackingType}
        onChange={(next) => onChange({ trackingType: next, usesLoad: next === 'time' && usesLoad })}
      />
      {trackingType === 'time' ? (
        <View style={styles.switchRow}>
          <Text variant="bodyMSemi" style={styles.switchLabel}>
            Suma peso
          </Text>
          <Switch
            value={usesLoad}
            onValueChange={(next) => onChange({ trackingType, usesLoad: next })}
            accessibilityLabel="Suma peso"
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.sm },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  switchLabel: { flex: 1 },
});
