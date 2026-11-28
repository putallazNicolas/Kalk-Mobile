import type { RepeatableFreeWorkout } from '@gym/core';
import { StyleSheet, View } from 'react-native';

import { formatLastDate } from '../../lib/quickAdd';
import { colors, radii, space, stroke } from '../../theme';
import { Icon } from '../icons';
import { PressableScale } from '../PressableScale';
import { Text } from '../Text';

interface RepeatFreeWorkoutRowProps {
  option: RepeatableFreeWorkout;
  onPress: () => void;
}

/** "Repetir un entreno libre" option (design/S7 §2): date, exercises and their series count. */
export function RepeatFreeWorkoutRow({ option, onPress }: RepeatFreeWorkoutRowProps) {
  const date = formatLastDate(option.workout.startedAt);
  const summary = option.exercises.map((e) => `${e.exerciseName} ×${e.sets}`).join(' · ');
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`Repetir el entreno libre del ${date}`}
      accessibilityHint={summary}
      onPress={onPress}
      style={styles.row}
    >
      <View style={styles.text}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {`Libre · ${date}`}
        </Text>
        <Text variant="caption" numberOfLines={2}>
          {summary}
        </Text>
      </View>
      <Icon name="replace" size={20} color="textSecondary" />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radii.lg,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  text: { flex: 1, minWidth: 0, gap: 3 },
});
