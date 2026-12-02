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
  const names = option.exercises.map((e) => e.exerciseName).join(', ');
  const count = option.exercises.length;
  const summary = `${date} · ${count} ${count === 1 ? 'ejercicio' : 'ejercicios'} · ${names}`;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`Repetir el entreno libre del ${date}`}
      accessibilityHint={summary}
      onPress={onPress}
      style={styles.row}
    >
      <View style={styles.icon}>
        <Icon name="replace" size={20} color="textBody" />
      </View>
      <View style={styles.text}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {option.workout.name}
        </Text>
        <Text variant="caption" numberOfLines={1}>
          {summary}
        </Text>
      </View>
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
    borderColor: colors.borderStrong,
    backgroundColor: colors.background,
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  text: { flex: 1, minWidth: 0, gap: 3 },
});
