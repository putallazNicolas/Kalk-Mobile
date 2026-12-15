import type { WorkoutComment } from '@gym/core';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useSettings } from '../../data/useSettings';
import { useCoach } from '../../lib/coach/CoachProvider';
import { workoutDayLabel } from '../../lib/coach/students';
import { timeAgo } from '../../lib/coach/timeAgo';
import { useCoachLoad } from '../../lib/coach/useCoachLoad';
import { useWorkoutComments } from '../../lib/coach/useWorkoutComments';
import {
  buildDiffView,
  changesLabel,
  type DiffExercise,
  type DiffSetRow,
  type DiffView,
} from '../../lib/coach/workoutDiff';
import { colors, radii, space } from '../../theme';
import { AuthNotice } from '../account/AuthNotice';
import { confirm } from '../ConfirmDialog';
import { Avatar } from '../coach/Avatar';
import { SignalNotice } from '../coach/SignalNotice';
import { ErrorState } from '../ErrorState';
import { Icon } from '../icons';
import { LoadingState } from '../LoadingState';
import { Text } from '../Text';

import { ProfileComposer } from './ProfileComposer';

const NO_COMMENTS: readonly never[] = [];
/** From this width the exercises go in two columns (the center column is 476 at 1440 and 316 at 1280). */
const TWO_COLUMNS_FROM = 440;

/**
 * The center of the profile (design/W3): the chosen workout against the program in two columns of
 * exercises, the student's note, the coach's comments and the composer. Opening it marks it seen.
 */
export function ProfileWorkout({
  studentId,
  workoutId,
  studentName,
  seriesText,
  nowMs,
  coachName,
}: {
  studentId: string;
  workoutId: string;
  studentName: string;
  /** «16 series · 58 min» from the list row (the detail has no totals). */
  seriesText: string;
  nowMs: number;
  coachName: string;
}) {
  const { client } = useCoach();
  const { unit } = useSettings();
  const detail = useCoachLoad(`workout:${studentId}:${workoutId}`, () =>
    client.workout(studentId, workoutId),
  );
  const exercises = useCoachLoad(`exercises:${studentId}`, () => client.exercises(studentId));
  const comments = useWorkoutComments(
    studentId,
    workoutId,
    detail.view?.data.comments ?? NO_COMMENTS,
  );
  const view = useMemo(
    () =>
      detail.view && exercises.view
        ? buildDiffView(detail.view.data, exercises.view.data.exercises, unit)
        : null,
    [detail.view, exercises.view, unit],
  );
  const [width, setWidth] = useState(0);
  const startedAt = view?.startedAt;
  useEffect(() => {
    if (startedAt === undefined) return;
    void Promise.resolve(client.markWorkoutSeen(studentId, startedAt)).catch(() => undefined);
  }, [client, studentId, startedAt]);

  const retry = () => {
    detail.reload();
    exercises.reload();
  };
  const stale = (detail.view?.stale ?? false) || (exercises.view?.stale ?? false);
  const fetchedAt = detail.view?.fetchedAt ?? exercises.view?.fetchedAt;
  const first = studentName.split(' ')[0] ?? studentName;

  if (!view) {
    return (
      <View style={styles.card}>
        {detail.loading || exercises.loading ? (
          <LoadingState />
        ) : detail.failure === 'offline' || exercises.failure === 'offline' ? (
          <AuthNotice
            text="Sin señal. El entreno se baja de internet; probá cuando vuelva."
            actionLabel="Reintentar"
            onAction={retry}
          />
        ) : detail.failure === 'not_found' ? (
          <Text variant="bodyM" color="textBody">
            Este entreno ya no está.
          </Text>
        ) : (
          <ErrorState message="No pudimos cargar el entreno." onRetry={retry} />
        )}
      </View>
    );
  }
  const subtitle = [workoutDayLabel(view.startedAt, nowMs), seriesText].filter(Boolean).join(' · ');
  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.card}
      showsVerticalScrollIndicator={false}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      {stale && fetchedAt ? (
        <SignalNotice nowMs={nowMs} fetchedAt={fetchedAt} onRetry={retry} />
      ) : null}
      <DiffColumns
        view={view}
        subtitle={subtitle}
        first={first}
        columns={width >= TWO_COLUMNS_FROM + 40 ? 2 : 1}
      />
      {comments.comments.map((c) => (
        <PanelComment
          key={c.id}
          comment={c}
          nowMs={nowMs}
          coachName={coachName}
          onDelete={() => void comments.remove(c.id)}
        />
      ))}
      <ProfileComposer onSend={comments.send} />
    </ScrollView>
  );
}

function DiffColumns({
  view,
  subtitle,
  first,
  columns,
}: {
  view: DiffView;
  subtitle: string;
  first: string;
  columns: 1 | 2;
}) {
  const split: DiffExercise[][] =
    columns === 2
      ? [view.exercises.filter((_, i) => i % 2 === 0), view.exercises.filter((_, i) => i % 2 === 1)]
      : [view.exercises];
  const tone = view.outsideProgram ? 'plain' : view.changes > 0 ? 'accent' : 'plain';
  const pill = view.outsideProgram
    ? 'Fuera del programa'
    : view.changes > 0
      ? `${changesLabel(view.changes)} respecto del programa`
      : 'Igual al programa';
  return (
    <View style={styles.diff}>
      <View style={styles.head}>
        <View style={styles.headTexts}>
          <Text variant="label" numberOfLines={1}>
            {subtitle.toUpperCase()}
          </Text>
          <Text variant="displayL" numberOfLines={2} accessibilityRole="header">
            {view.name}
          </Text>
        </View>
        <View style={[styles.pill, tone === 'accent' ? styles.pillAccent : styles.pillPlain]}>
          <Text variant="pill" color={tone === 'accent' ? 'accent' : 'textBody'}>
            {pill}
          </Text>
        </View>
      </View>
      <View style={styles.columns}>
        {split.map((col, i) => (
          <View key={i} style={styles.column}>
            {col.map((e) => (
              <ExerciseBlock key={e.key} exercise={e} />
            ))}
          </View>
        ))}
      </View>
      {view.dayNote ? (
        <View style={styles.dayNote}>
          <Icon name="note" size={14} color="textTertiary" />
          <Text variant="caption" color="textSecondary" style={styles.dayNoteText}>
            {`Nota de ${first}: «${view.dayNote}»`}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function ExerciseBlock({ exercise }: { exercise: DiffExercise }) {
  const tag = exercise.skipped
    ? 'SALTEÓ'
    : exercise.addedExercise
      ? 'AGREGÓ'
      : exercise.extraSets > 0
        ? `+${exercise.extraSets} ${exercise.extraSets === 1 ? 'serie' : 'series'}`
        : null;
  return (
    <View style={styles.exercise}>
      <View style={styles.exHead}>
        <Text variant="panelExercise" numberOfLines={2} style={styles.exName}>
          {exercise.name}
        </Text>
        {tag ? (
          <View style={[styles.pill, exercise.skipped ? styles.pillPlain : styles.pillAccent]}>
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
        <Text variant="caption" color="textSecondary">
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
      <Text
        variant="diffSet"
        color={row.completed ? 'textPrimary' : 'textTertiary'}
        numberOfLines={1}
        style={[styles.setDone, skipped && styles.struck]}
      >
        {row.done}
      </Text>
      <View style={styles.planCol}>
        {row.plan ? (
          <Text variant="authNote" color="textTertiary" style={styles.plan}>
            {row.plan}
          </Text>
        ) : null}
      </View>
      {row.added ? (
        <View style={[styles.pill, styles.pillAccent]}>
          <Text variant="pill" color="accent">
            AGREGÓ
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** One of the coach's comments: avatar, «Vos · hace 10 min» and the text; «Borrar» asks first. */
export function PanelComment({
  comment,
  nowMs,
  coachName,
  onDelete,
}: {
  comment: Pick<WorkoutComment, 'text' | 'createdAt' | 'updatedAt'>;
  nowMs: number;
  coachName: string;
  onDelete?: () => void;
}) {
  async function ask() {
    const ok = await confirm({
      title: '¿Borrar el comentario?',
      message: 'Tu alumno deja de verlo.',
      confirmLabel: 'Borrar',
      destructive: true,
    });
    if (ok) onDelete?.();
  }
  const edited = comment.updatedAt !== comment.createdAt;
  return (
    <View
      style={styles.comment}
      accessibilityLabel={`Tu comentario, ${timeAgo(comment.createdAt, nowMs)}: ${comment.text}`}
    >
      <Avatar name={coachName || 'Vos'} size={28} />
      <View style={styles.commentBody}>
        <View style={styles.commentTop}>
          <Text variant="caption" color="textSecondary" style={styles.commentWho}>
            {`Vos · ${timeAgo(comment.createdAt, nowMs)}${edited ? ' · editado' : ''}`}
          </Text>
          {onDelete ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Borrar comentario"
              onPress={() => void ask()}
              hitSlop={8}
            >
              <Text variant="caption" color="textTertiary">
                Borrar
              </Text>
            </Pressable>
          ) : null}
        </View>
        <Text variant="bodyM">{comment.text}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, minHeight: 0 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: 20,
    gap: space.lg,
  },
  diff: { gap: space.md },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, flexWrap: 'wrap' },
  headTexts: { flex: 1, minWidth: 160, gap: 2 },
  columns: { flexDirection: 'row', gap: 32 },
  column: { flex: 1, minWidth: 0, gap: space.lg },
  exercise: { gap: 4 },
  exHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: 2 },
  exName: { flex: 1, minWidth: 0 },
  set: { flexDirection: 'row', alignItems: 'center', minHeight: 38, gap: 0 },
  setNum: { width: 26 },
  dotCol: { width: 22, alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: radii.pill, backgroundColor: colors.accent },
  setDone: { flexShrink: 0 },
  planCol: { flex: 1, minWidth: 0, paddingHorizontal: space.sm },
  plan: { textAlign: 'right' },
  struck: { textDecorationLine: 'line-through' },
  pill: {
    paddingHorizontal: space.sm + 2,
    paddingVertical: 3,
    borderRadius: radii.sm,
    alignSelf: 'flex-start',
  },
  pillAccent: { backgroundColor: colors.accentMuted },
  pillPlain: { backgroundColor: colors.fillFaint },
  dayNote: {
    flexDirection: 'row',
    gap: space.sm,
    alignItems: 'flex-start',
    paddingTop: space.md,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  dayNoteText: { flex: 1, fontStyle: 'italic' },
  comment: {
    flexDirection: 'row',
    gap: space.md,
    padding: 16,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceRaised,
  },
  commentBody: { flex: 1, minWidth: 0, gap: 4 },
  commentTop: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md },
  commentWho: { flex: 1 },
});
