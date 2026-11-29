import { MUSCLE_GROUPS, MUSCLE_GROUP_LABELS, type MuscleGroup, type TrackingType } from '@gym/core';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { colors, hit, inputType, radii, space, stroke } from '../../theme';
import { Button } from '../Button';
import { Chip } from '../Chip';
import { SegmentedControl } from '../SegmentedControl';
import { Switch } from '../Switch';
import { Text } from '../Text';

export interface QuickCreateValues {
  name: string;
  muscleGroup?: MuscleGroup;
  trackingType: TrackingType;
  usesLoad: boolean;
}

interface QuickCreateInlineProps {
  initialName: string;
  busy: boolean;
  onSubmit: (values: QuickCreateValues) => void;
}

const TRACKING_OPTIONS = [
  { value: 'reps', label: 'Repeticiones' },
  { value: 'time', label: 'Tiempo' },
] as const;

/**
 * "Crear sin salir" (design/S7 §2): name already typed, optional muscle group chips, reps/time
 * control and "Crear y agregar". The fields scroll; the button stays pinned under them, so it
 * is never under the keyboard.
 */
export function QuickCreateInline({ initialName, busy, onSubmit }: QuickCreateInlineProps) {
  const [name, setName] = useState(initialName);
  const [group, setGroup] = useState<MuscleGroup | undefined>(undefined);
  const [trackingType, setTrackingType] = useState<TrackingType>('reps');
  const [usesLoad, setUsesLoad] = useState(false);
  const valid = name.trim().length > 0;

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.fields}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text variant="label">Nombre</Text>
        <TextInput
          accessibilityLabel="Nombre del ejercicio"
          value={name}
          onChangeText={setName}
          placeholder="Nombre del ejercicio"
          placeholderTextColor={colors.textDisabled}
          selectionColor={colors.accent}
          style={styles.input}
        />
        <Text variant="label">Grupo muscular (opcional)</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
        >
          {MUSCLE_GROUPS.map((g) => (
            <Chip
              key={g}
              label={MUSCLE_GROUP_LABELS[g]}
              selected={group === g}
              onPress={() => setGroup(group === g ? undefined : g)}
            />
          ))}
        </ScrollView>
        <SegmentedControl
          variant="mode"
          accessibilityLabel="Cómo se registra"
          options={[...TRACKING_OPTIONS]}
          value={trackingType}
          onChange={setTrackingType}
        />
        {trackingType === 'time' ? (
          <View style={styles.switchRow}>
            <Text variant="bodyMSemi" style={styles.switchLabel}>
              Suma peso
            </Text>
            <Switch value={usesLoad} onValueChange={setUsesLoad} accessibilityLabel="Suma peso" />
          </View>
        ) : null}
      </ScrollView>
      <Button
        title="Crear y agregar"
        size="lg"
        icon="add"
        loading={busy}
        disabled={!valid}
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
  root: { flex: 1, gap: space.md },
  fields: { gap: space.sm, paddingBottom: space.sm },
  input: {
    ...inputType.bodyInput,
    minHeight: hit.min + space.xs,
    backgroundColor: colors.background,
    color: colors.textPrimary,
    borderWidth: stroke.regular,
    borderColor: colors.border,
    borderRadius: radii.sm,
    paddingHorizontal: space.lg,
  },
  chips: { gap: space.sm, paddingVertical: space.xs },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  switchLabel: { flex: 1 },
});
