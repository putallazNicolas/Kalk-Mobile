import { MUSCLE_GROUPS, MUSCLE_GROUP_LABELS, type MuscleGroup, type TrackingType } from '@gym/core';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { colors, radii, space, stroke } from '../../theme';
import { Button } from '../Button';
import { Chip } from '../Chip';
import { Text } from '../Text';
import { TrackingTypeControl } from '../TrackingTypeControl';

export interface QuickCreateValues {
  name: string;
  muscleGroup?: MuscleGroup;
  trackingType: TrackingType;
  usesLoad: boolean;
}

interface QuickCreateInlineProps {
  /** What was typed in the search: it is the name (the search stays editable above). */
  name: string;
  busy: boolean;
  onSubmit: (values: QuickCreateValues) => void;
}

/**
 * "Crear sin salir" (design/G1 "Crear sin salir"): a card "NUEVO · NAME" with optional muscle
 * group chips and the reps/time control. The card scrolls; "Crear y agregar" stays pinned under
 * it, so it is never under the keyboard (the design draws it inside the card).
 */
export function QuickCreateInline({ name, busy, onSubmit }: QuickCreateInlineProps) {
  const [group, setGroup] = useState<MuscleGroup | undefined>(undefined);
  const [trackingType, setTrackingType] = useState<TrackingType>('reps');
  const [usesLoad, setUsesLoad] = useState(false);

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.fields}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>
          <Text variant="label" color="accent" numberOfLines={1}>
            {`Nuevo · ${name.trim()}`}
          </Text>
          <View style={styles.chips}>
            {MUSCLE_GROUPS.map((g) => (
              <Chip
                key={g}
                label={MUSCLE_GROUP_LABELS[g]}
                selected={group === g}
                onPress={() => setGroup(group === g ? undefined : g)}
              />
            ))}
          </View>
          <TrackingTypeControl
            trackingType={trackingType}
            usesLoad={usesLoad}
            onChange={(next) => {
              setTrackingType(next.trackingType);
              setUsesLoad(next.usesLoad);
            }}
          />
          <Text variant="caption" color="textTertiary">
            El grupo es opcional. Queda como propio y lo completás después.
          </Text>
        </View>
      </ScrollView>
      <Button
        title="Crear y agregar"
        size="lg"
        loading={busy}
        disabled={name.trim().length === 0}
        onPress={() =>
          onSubmit({
            name: name.trim(),
            muscleGroup: group,
            trackingType,
            usesLoad: trackingType === 'time' && usesLoad,
          })
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, gap: space.md, paddingBottom: space.sm },
  fields: { gap: space.sm, paddingBottom: space.sm },
  card: {
    gap: space.sm,
    padding: space.md,
    borderRadius: radii.xl,
    borderWidth: stroke.hairline,
    borderColor: colors.accentBorder,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
