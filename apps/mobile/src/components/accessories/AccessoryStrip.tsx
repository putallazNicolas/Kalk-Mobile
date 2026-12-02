import type { Accessory } from '@gym/core';
import { StyleSheet, View } from 'react-native';

import { space } from '../../theme';

import { AccessoryChip } from './AccessoryChip';

/** Left inset that lines the chips up with ANTERIOR: row padding + # column + gap. */
export const STRIP_INSET = space.sm + 24 + space.sm;

interface AccessoryStripProps {
  /** The exercise's chips (getExerciseAccessories). */
  chips: Accessory[];
  /** Accessories of the set. */
  selected: readonly string[];
  onToggle: (accessoryId: string, on: boolean) => void;
  /** Under a set row (40 pt inset, aligned with ANTERIOR) or inside the group load panel. */
  inPanel?: boolean;
}

/** Chips of the set in focus, under its numbers (design/S9 AccessoryStrip). */
export function AccessoryStrip({
  chips,
  selected,
  onToggle,
  inPanel = false,
}: AccessoryStripProps) {
  if (chips.length === 0) return null;
  return (
    <View style={[styles.strip, inPanel && styles.inPanel]} testID="accessory-strip">
      {chips.map((a) => (
        <AccessoryChip
          key={a.id}
          name={a.name}
          on={selected.includes(a.id)}
          onToggle={(on) => onToggle(a.id, on)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.xs + 2,
    paddingTop: space.sm,
    paddingRight: space.sm,
    paddingBottom: 2,
    paddingLeft: STRIP_INSET,
  },
  // The panel already spaces its rows.
  inPanel: { paddingTop: 0, paddingRight: 0, paddingBottom: 0, paddingLeft: 0 },
});
