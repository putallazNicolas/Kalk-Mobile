import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import type { CoachStudent } from '@gym/core';

import { lastWorkoutText } from '../../lib/coach/students';
import { isRecent, studentStatus, type StudentStatus } from '../../lib/panel/students';
import { colors, radii, space, stroke } from '../../theme';
import { Avatar } from '../coach/Avatar';
import { WeekDots } from '../coach/WeekDots';
import { Icon } from '../icons';
import { Text } from '../Text';

/** Column widths of the table (design/W2): the wide layout, and the 1024–1279 one without «Estado». */
const COLS = {
  wide: { avatar: 40, week: 120, last: 150, more: 40 },
  compact: { avatar: 36, week: 110, last: 140, more: 0 },
} as const;

/** StudentTable (design/W2): a row of 60 per student; the whole row opens the student. */
export function StudentTable({
  students,
  nowMs,
  compact,
  activeIndex,
  onOpen,
}: {
  students: readonly CoachStudent[];
  nowMs: number;
  /** 1024–1279: no «Estado» column. */
  compact: boolean;
  /** Row highlighted by the keyboard (−1 = none). */
  activeIndex: number;
  onOpen: (student: CoachStudent) => void;
}) {
  const cols = compact ? COLS.compact : COLS.wide;
  return (
    <View style={styles.card} accessibilityRole="list">
      <View style={[styles.grid, styles.head]}>
        <View style={{ width: cols.avatar }} />
        <Text variant="panelColumn" color="textTertiary" style={styles.name}>
          Alumno
        </Text>
        <Text variant="panelColumn" color="textTertiary" style={styles.program}>
          Programa
        </Text>
        <Text variant="panelColumn" color="textTertiary" style={{ width: cols.week }}>
          Esta semana
        </Text>
        <Text variant="panelColumn" color="textTertiary" style={{ width: cols.last }}>
          {compact ? 'Último' : 'Último entreno'}
        </Text>
        {compact ? null : (
          <Text variant="panelColumn" color="textTertiary" style={styles.status}>
            Estado
          </Text>
        )}
        {compact ? null : <View style={{ width: cols.more }} />}
      </View>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.rows}>
        {students.map((s, i) => (
          <Row
            key={s.userId}
            student={s}
            nowMs={nowMs}
            compact={compact}
            active={i === activeIndex}
            last={i === students.length - 1}
            onPress={() => onOpen(s)}
          />
        ))}
      </ScrollView>
    </View>
  );
}

function Row({
  student,
  nowMs,
  compact,
  active,
  last,
  onPress,
}: {
  student: CoachStudent;
  nowMs: number;
  compact: boolean;
  active: boolean;
  last: boolean;
  onPress: () => void;
}) {
  const cols = compact ? COLS.compact : COLS.wide;
  const target = student.weeklyTarget ?? 0;
  const done = student.workoutsSince;
  const status = studentStatus(student, nowMs);
  const lastText = student.lastWorkoutAt
    ? lastWorkoutText(student.lastWorkoutAt, nowMs)
    : 'Todavía no entrenó';
  const count = target > 0 ? `${done}/${target}` : '';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${student.displayName}. ${student.programName ?? 'Sin programa'}. ${count ? `${count} esta semana. ` : ''}${lastText}`}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={(state) => [
        styles.grid,
        styles.row,
        !last && styles.rowDivider,
        // `hovered` exists on web only.
        (active || (state as { hovered?: boolean }).hovered) && styles.rowActive,
      ]}
    >
      <View style={{ width: cols.avatar }}>
        <Avatar name={student.displayName} size={32} fill="border" />
      </View>
      <Text variant="panelName" numberOfLines={1} style={styles.name}>
        {student.displayName}
      </Text>
      <View style={styles.program}>
        <Text variant="panelCell" numberOfLines={1}>
          {student.programName ?? 'Sin programa'}
        </Text>
        <Text variant="panelCount" color="textTertiary">
          {target > 0 ? `${target} ${target === 1 ? 'día' : 'días'}` : '—'}
        </Text>
      </View>
      <View style={[styles.week, { width: cols.week }]}>
        {target > 0 ? <WeekDots done={done} target={target} /> : null}
        <Text variant="panelCount" color="textSecondary">
          {count}
        </Text>
      </View>
      <Text
        variant="panelCell"
        color={isRecent(student, nowMs) ? 'textPrimary' : 'textBody'}
        numberOfLines={1}
        style={{ width: cols.last }}
      >
        {lastText}
      </Text>
      {compact ? null : (
        <View style={styles.status}>
          <StatusTag status={status} />
        </View>
      )}
      {compact ? null : (
        <View style={{ width: cols.more }}>
          <Icon name="more" size={20} color="textTertiary" />
        </View>
      )}
    </Pressable>
  );
}

function StatusTag({ status }: { status: StudentStatus }) {
  if (!status) return null;
  const idle = status.kind === 'idle';
  const text =
    status.kind === 'idle'
      ? `${status.days} días sin entrenar`
      : status.kind === 'new'
        ? 'Nueva'
        : 'Sin programa';
  return (
    <View style={[styles.tag, idle && styles.tagIdle]}>
      <Text variant="pill" color={idle ? 'record' : 'textBody'} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    minHeight: 120,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  rows: { flex: 1 },
  grid: { flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingHorizontal: 18 },
  head: { height: 40, borderBottomWidth: stroke.hairline, borderBottomColor: colors.divider },
  row: { height: 60 },
  rowDivider: { borderBottomWidth: stroke.hairline, borderBottomColor: colors.divider },
  rowActive: { backgroundColor: colors.surfaceRaised },
  name: { flex: 1.6, minWidth: 0 },
  program: { flex: 1.1, minWidth: 0 },
  status: { flex: 1, minWidth: 0 },
  week: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  tag: {
    height: 24,
    paddingHorizontal: 9,
    borderRadius: radii.md + 2,
    backgroundColor: colors.surfaceRaised,
    justifyContent: 'center',
    alignSelf: 'stretch',
  },
  tagIdle: { backgroundColor: colors.recordMuted },
});
