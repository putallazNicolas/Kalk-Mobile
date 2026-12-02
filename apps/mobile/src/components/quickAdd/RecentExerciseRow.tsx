import { MUSCLE_GROUP_LABELS, type Exercise, type PreviousSet, type WeightUnit } from '@gym/core';
import { StyleSheet, View } from 'react-native';

import { formatLastDate, formatLastSets } from '../../lib/quickAdd';
import { colors, radii, space, stroke } from '../../theme';
import { Icon } from '../icons';
import { PressableScale } from '../PressableScale';
import { Text } from '../Text';

interface RecentExerciseRowProps {
  exercise: Exercise;
  /** Last session; absent for an exercise never done (a search match). */
  last?: { date: string; sets: PreviousSet[] };
  unit: WeightUnit;
  onPress: () => void;
}

/**
 * Row of the QuickAddSheet (design/S7 §2): name, how it went last time, when, and a 32 pt +.
 * The whole row is the button; timed exercises carry the TIEMPO tag.
 */
export function RecentExerciseRow({ exercise, last, unit, onPress }: RecentExerciseRowProps) {
  const sets = last ? formatLastSets(last.sets, unit) : '';
  const date = last ? formatLastDate(last.date) : '';
  const detail = last ? sets : MUSCLE_GROUP_LABELS[exercise.muscleGroup];
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`Agregar ${exercise.name}`}
      accessibilityHint={[detail, date].filter(Boolean).join(' · ')}
      onPress={onPress}
      style={styles.row}
    >
      <View style={styles.text}>
        <View style={styles.nameRow}>
          <Text variant="bodyStrong" style={styles.name} numberOfLines={1}>
            {exercise.name}
          </Text>
          {exercise.trackingType === 'time' ? (
            <View style={styles.tag}>
              <Text variant="tagSmall" color="textBody">
                Tiempo
              </Text>
            </View>
          ) : null}
        </View>
        <Text variant="caption" numberOfLines={1}>
          {detail}
        </Text>
      </View>
      {date ? (
        <Text variant="caption" color="textTertiary" style={styles.date}>
          {date}
        </Text>
      ) : null}
      <View style={styles.plus}>
        <Icon name="add" size={18} color="textPrimary" strokeWidth={2.6} />
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.sm,
    paddingLeft: space.md,
    paddingRight: space.md,
    marginBottom: space.xs + 2,
    borderRadius: radii.lg - 2,
    backgroundColor: colors.surface,
  },
  text: { flex: 1, minWidth: 0, gap: 3 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  name: { flexShrink: 1 },
  tag: {
    paddingVertical: 1,
    paddingHorizontal: space.sm - 2,
    borderRadius: radii.sm - 3,
    borderWidth: stroke.hairline,
    borderColor: colors.borderStrong,
  },
  date: { flexShrink: 0 },
  plus: {
    width: 32,
    height: 32,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: stroke.hairline,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
});
