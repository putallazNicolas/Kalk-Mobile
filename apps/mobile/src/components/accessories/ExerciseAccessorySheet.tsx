import {
  MAX_ACCESSORIES_PER_EXERCISE,
  type Accessory,
  type Exercise,
  type MovementPattern,
} from '@gym/core';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useRepositories, useServices } from '../../data/DataProvider';
import { attempt } from '../../lib/errors';
import { haptics } from '../../lib/haptics';
import { colors, hit, radii, space, stroke } from '../../theme';
import { SheetFrame } from '../ActionSheet';
import { Icon } from '../icons';
import { Text } from '../Text';

/** How the note names the movement ("De entrada, por ser bisagra: …"). */
export const PATTERN_LABEL: Record<MovementPattern, string> = {
  push_upper: 'empuje de torso',
  pull: 'tracción',
  push_lower: 'empuje de pierna',
  hinge: 'bisagra',
  squat: 'sentadilla',
  isolation: 'aislamiento',
};

const BOX = 28;

/** "straps y cinturón", "straps, magnesio y cinturón". */
function joinNames(names: string[]): string {
  const lower = names.map((n) => n.toLocaleLowerCase('es'));
  if (lower.length <= 1) return lower.join('');
  return `${lower.slice(0, -1).join(', ')} y ${lower[lower.length - 1]}`;
}

interface ExerciseAccessorySheetProps {
  visible: boolean;
  /** Catalog exercise id (Exercise.id). */
  exerciseId: string;
  exerciseName: string;
  onClose: () => void;
  /** After each saved change: the chips of this exercise changed. */
  onSaved?: () => void;
}

/**
 * "Accesorios" from the exercise ⋯ (design/S9 ExerciseAccessorySheet, AC2): the accessories ticked
 * in Perfil with checkboxes, at most 3, and which come by default for its movement. Every change
 * is saved at once (ExerciseAccessory) and applies from now on.
 */
export function ExerciseAccessorySheet({
  visible,
  exerciseId,
  exerciseName,
  onClose,
  onSaved,
}: ExerciseAccessorySheetProps) {
  const repos = useRepositories();
  const services = useServices();
  const [data, setData] = useState<{
    exercise: Exercise | null;
    visible: Accessory[];
    chosen: string[];
  } | null>(null);

  useEffect(() => {
    if (!visible) return;
    let live = true;
    void (async () => {
      const [exercise, all, current] = await Promise.all([
        repos.exercises.getById(exerciseId),
        repos.accessories.list(),
        services.getExerciseAccessories(exerciseId),
      ]);
      if (!live) return;
      setData({
        exercise,
        visible: all.filter((a) => a.isVisible && !a.deletedAt),
        chosen: current.map((a) => a.id),
      });
    })();
    return () => {
      live = false;
    };
  }, [visible, exerciseId, repos, services]);

  const pattern = data?.exercise?.movementPattern;
  const list = data?.visible ?? [];
  const chosen = data?.chosen ?? [];
  const byDefault = pattern
    ? list.filter((a) => a.defaultPatterns.includes(pattern)).slice(0, MAX_ACCESSORIES_PER_EXERCISE)
    : [];
  const full = chosen.length >= MAX_ACCESSORIES_PER_EXERCISE;

  function toggle(id: string) {
    if (!data) return;
    const on = !chosen.includes(id);
    if (on && full) return;
    const next = list.filter((a) => (a.id === id ? on : chosen.includes(a.id))).map((a) => a.id);
    haptics.selection();
    setData({ ...data, chosen: next });
    void attempt(() => repos.accessories.setExerciseAccessories(exerciseId, next)).then((r) => {
      if (r) onSaved?.();
    });
  }

  let note: string;
  if (!pattern) note = '';
  else if (byDefault.length > 0)
    note = `De entrada, por ser ${PATTERN_LABEL[pattern]}: ${joinNames(byDefault.map((a) => a.name))}. El cambio queda guardado para este ejercicio.`;
  else
    note = `Por ser ${PATTERN_LABEL[pattern]}, no sale ninguno de entrada. El cambio queda guardado para este ejercicio.`;

  return (
    <SheetFrame
      visible={visible}
      label={`Accesorios de ${exerciseName}`}
      labelRight={data ? `${chosen.length} de ${MAX_ACCESSORIES_PER_EXERCISE}` : undefined}
      onClose={onClose}
    >
      {data && list.length === 0 ? (
        <Text variant="caption" color="textTertiary" style={styles.note}>
          Todavía no elegiste accesorios: tildalos en Perfil, en «Accesorios por serie».
        </Text>
      ) : null}
      {list.map((a) => {
        const on = chosen.includes(a.id);
        const disabled = !on && full;
        return (
          <Pressable
            key={a.id}
            accessibilityRole="checkbox"
            accessibilityLabel={a.name}
            accessibilityState={{ checked: on, disabled }}
            disabled={disabled}
            onPress={() => toggle(a.id)}
            style={({ pressed }) => [
              styles.row,
              pressed && styles.rowPressed,
              disabled && styles.disabled,
            ]}
          >
            <View style={[styles.box, on ? styles.boxOn : styles.boxOff]}>
              {on ? <Icon name="check" size={18} color="onAccent" strokeWidth={3.2} /> : null}
            </View>
            <Text variant="bodySemiStrong" numberOfLines={1} style={styles.name}>
              {a.name}
            </Text>
            {byDefault.includes(a) ? (
              <Text variant="hint" color="textTertiary">
                de entrada
              </Text>
            ) : null}
          </Pressable>
        );
      })}
      {note && list.length > 0 ? (
        <Text variant="caption" color="textTertiary" style={styles.note}>
          {note}
        </Text>
      ) : null}
    </SheetFrame>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: hit.row - 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
  },
  rowPressed: { backgroundColor: colors.border },
  disabled: { opacity: 0.4 },
  box: {
    width: BOX,
    height: BOX,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: colors.textPrimary },
  boxOff: { borderWidth: stroke.thick, borderColor: colors.borderStrong },
  name: { flex: 1 },
  note: { paddingHorizontal: space.lg, paddingTop: space.sm },
});
