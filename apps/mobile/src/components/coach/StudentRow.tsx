import { StyleSheet, View } from 'react-native';

import type { CoachStudent } from '@gym/core';

import { useCoach } from '../../lib/coach/CoachProvider';
import { acceptedText, activeProgram, lastWorkoutText, studentTag } from '../../lib/coach/students';
import { useCoachLoad } from '../../lib/coach/useCoachLoad';
import { colors, radii, space } from '../../theme';
import { PressableScale } from '../PressableScale';
import { Text } from '../Text';

import { Avatar } from './Avatar';
import { WeekDots } from './WeekDots';

/** A row of the StudentList (design/S12 P4): avatar, name, program · last workout, week dots, «3/4». */
export function StudentRow({
  student,
  nowMs,
  onPress,
  first,
}: {
  student: CoachStudent;
  nowMs: number;
  onPress: () => void;
  first: boolean;
}) {
  const { client } = useCoach();
  // The program only decorates the row: while it loads (or if it fails) the row still works.
  const routines = useCoachLoad(`routines:${student.userId}`, () =>
    client.routines(student.userId),
  );
  const program = routines.view ? activeProgram(routines.view.data.routines) : null;
  const tag = studentTag(student, nowMs);
  const never = !student.lastWorkoutAt;
  const last = student.lastWorkoutAt
    ? lastWorkoutText(student.lastWorkoutAt, nowMs)
    : `Todavía no entrenó · ${acceptedText(student.linkedAt, nowMs)}`;
  const line = [program?.name, never ? null : last].filter(Boolean).join(' · ') || last;
  const target = program?.target ?? 0;
  const done = student.workoutsSince;
  const count = target > 0 ? `${done}/${target}` : `${done}`;
  const tagText = tag?.kind === 'idle' ? `${tag.days} días sin entrenar` : 'Nueva';
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${student.displayName}. ${line}. ${count} esta semana${tag ? `. ${tagText}` : ''}`}
      onPress={onPress}
      scaleTo={0.99}
      style={[styles.row, !first && styles.divider]}
    >
      <Avatar name={student.displayName} size={40} />
      <View style={styles.texts}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {student.displayName}
        </Text>
        <Text variant="caption" numberOfLines={1}>
          {line}
        </Text>
        {tag ? (
          <View style={[styles.tag, tag.kind === 'idle' ? styles.tagIdle : styles.tagNew]}>
            <Text variant="pill" color={tag.kind === 'idle' ? 'record' : 'textBody'}>
              {tagText}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={styles.week}>
        <WeekDots done={done} target={target} />
        <Text variant="numXS" color="textSecondary">
          {count}
        </Text>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  divider: { borderTopWidth: 1, borderTopColor: colors.divider },
  texts: { flex: 1, gap: 2 },
  week: { alignItems: 'flex-end', gap: 4 },
  tag: {
    alignSelf: 'stretch',
    marginTop: 6,
    paddingHorizontal: space.sm + 2,
    paddingVertical: 5,
    borderRadius: radii.md,
  },
  tagIdle: { backgroundColor: colors.recordMuted },
  tagNew: { backgroundColor: colors.fillFaint },
});
