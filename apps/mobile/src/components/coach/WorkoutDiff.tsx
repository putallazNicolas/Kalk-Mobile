import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  changesLabel,
  type DiffExercise,
  type DiffSetRow,
  type DiffView,
} from '../../lib/coach/workoutDiff';
import { colors, radii, space } from '../../theme';
import { Icon } from '../icons';
import { Text } from '../Text';

/** WorkoutDiff (design/S12 P5): what the student did, set by set, marked against the program. */
export function WorkoutDiff({
  view,
  subtitle,
  studentFirstName,
  comments,
}: {
  view: DiffView;
  subtitle: string;
  studentFirstName: string;
  /** The coach's own comments (P8): between the head and the sets. */
  comments?: ReactNode;
}) {
  return (
    <View style={styles.root}>
      <View style={styles.head}>
        <Text variant="label" numberOfLines={1}>
          {subtitle.toUpperCase()}
        </Text>
        <Text variant="displayL" numberOfLines={2} accessibilityRole="header">
          {view.name}
        </Text>
        {view.outsideProgram ? (
          <View style={[styles.pill, styles.pillPlain]}>
            <Text variant="pill" color="textBody">
              Fuera del programa
            </Text>
          </View>
        ) : view.changes > 0 ? (
          <View style={[styles.pill, styles.pillChanges]}>
            <Text variant="pill" color="accent">
              {`${changesLabel(view.changes)} respecto del programa`}
            </Text>
          </View>
        ) : (
          <View style={[styles.pill, styles.pillPlain]}>
            <Text variant="pill" color="textBody">
              Igual al programa
            </Text>
          </View>
        )}
      </View>
      {comments}
      {view.exercises.map((e) => (
        <ExerciseCard key={e.key} exercise={e} />
      ))}
      {view.dayNote ? (
        <View style={styles.dayNote}>
          <Icon name="note" size={14} color="textTertiary" />
          <Text variant="caption" color="textSecondary" style={styles.dayNoteText}>
            {`Nota de ${studentFirstName}: «${view.dayNote}»`}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function ExerciseCard({ exercise }: { exercise: DiffExercise }) {
  const tag = exercise.skipped
    ? 'SALTEÓ'
    : exercise.addedExercise
      ? 'AGREGÓ'
      : exercise.extraSets > 0
        ? `+${exercise.extraSets} ${exercise.extraSets === 1 ? 'serie' : 'series'}`
        : null;
  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <Text variant="displayS" numberOfLines={2} style={styles.cardName}>
          {exercise.name}
        </Text>
        {tag ? (
          <View style={[styles.pill, exercise.skipped ? styles.pillPlain : styles.pillChanges]}>
            <Text variant="pill" color={exercise.skipped ? 'textBody' : 'accent'}>
              {tag}
            </Text>
          </View>
        ) : null}
      </View>
      {exercise.rows.map((row) => (
        <SetLine key={row.key} row={row} skipped={exercise.skipped} />
      ))}
      {exercise.note ? (
        <Text variant="caption" color="textSecondary" style={styles.exNote}>
          {exercise.note}
        </Text>
      ) : null}
    </View>
  );
}

function SetLine({ row, skipped }: { row: DiffSetRow; skipped: boolean }) {
  return (
    <View
      style={styles.set}
      accessible
      accessibilityLabel={`Serie ${row.number}: ${row.done}${row.changed ? ', cambió' : ''}${row.plan ? `, ${row.plan}` : ''}${skipped ? ', salteada' : ''}`}
    >
      <Text variant="numS" color="textTertiary" style={styles.setNum}>
        {row.number}
      </Text>
      <View style={styles.dotCol}>{row.changed ? <View style={styles.dot} /> : null}</View>
      <View style={styles.setTexts}>
        <Text
          variant="diffSet"
          color={row.completed ? 'textPrimary' : 'textTertiary'}
          style={skipped ? styles.struck : undefined}
        >
          {row.done}
        </Text>
        {row.plan ? (
          <Text variant="authNote" color="textTertiary">
            {row.plan}
          </Text>
        ) : null}
      </View>
      {row.added ? (
        <View style={[styles.pill, styles.pillChanges, styles.setPill]}>
          <Text variant="pill" color="accent">
            AGREGÓ
          </Text>
        </View>
      ) : skipped ? (
        <View style={[styles.pill, styles.pillPlain, styles.setPill]}>
          <Text variant="pill" color="textBody">
            SALTEÓ
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.sm + 2 },
  head: { gap: space.xs, alignItems: 'flex-start', marginBottom: space.xs },
  pill: {
    paddingHorizontal: space.sm + 2,
    paddingVertical: 3,
    borderRadius: radii.sm,
    alignSelf: 'flex-start',
  },
  pillChanges: { backgroundColor: colors.accentMuted },
  pillPlain: { backgroundColor: colors.fillFaint },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 4,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    marginBottom: 4,
  },
  cardName: { flex: 1 },
  set: { flexDirection: 'row', alignItems: 'center', minHeight: 40, gap: 0 },
  setNum: { width: 26 },
  dotCol: { width: 22, alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: radii.pill, backgroundColor: colors.accent },
  setTexts: { flex: 1 },
  setPill: { alignSelf: 'center' },
  struck: { textDecorationLine: 'line-through' },
  exNote: { marginTop: 4 },
  dayNote: {
    flexDirection: 'row',
    gap: space.sm,
    paddingHorizontal: 4,
    paddingTop: space.xs,
    alignItems: 'flex-start',
  },
  dayNoteText: { flex: 1, fontStyle: 'italic' },
});
