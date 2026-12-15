import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import {
  ErrorState,
  IconButton,
  LoadingState,
  ScreenContainer,
  Text,
} from '../../../../components';
import { AuthNotice } from '../../../../components/account/AuthNotice';
import { SignalNotice } from '../../../../components/coach/SignalNotice';
import { CommentBubble, CommentComposer } from '../../../../components/coach/CommentComposer';
import { WorkoutDiff } from '../../../../components/coach/WorkoutDiff';
import { useSettings } from '../../../../data/useSettings';
import { useCoach } from '../../../../lib/coach/CoachProvider';
import { weekStartIso, workoutDayLabel } from '../../../../lib/coach/students';
import { useCoachLoad } from '../../../../lib/coach/useCoachLoad';
import { useWorkoutComments } from '../../../../lib/coach/useWorkoutComments';
import { buildDiffView } from '../../../../lib/coach/workoutDiff';
import { useNow } from '../../../../lib/useNow';
import { space } from '../../../../theme';

const NO_COMMENTS: readonly never[] = [];

/** WorkoutDiff screen (design/S12 P5 «Un entreno · qué cambió») with the coach's comments (P8). */
export default function StudentWorkoutRoute() {
  const router = useRouter();
  const { studentId, workoutId } = useLocalSearchParams<{ studentId: string; workoutId: string }>();
  const { client } = useCoach();
  const { unit } = useSettings();
  const now = useNow(60_000);
  const detail = useCoachLoad(`workout:${studentId}:${workoutId}`, () =>
    client.workout(studentId, workoutId),
  );
  const exercises = useCoachLoad(`exercises:${studentId}`, () => client.exercises(studentId));
  const weekStart = weekStartIso(new Date(now));
  const students = useCoachLoad(`students:${weekStart}`, () => client.students(weekStart));
  const studentName = students.view?.data.students.find((s) => s.userId === studentId)?.displayName;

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
  // Panel W2: opening a workout marks it seen. Fire and forget: offline or failing, nothing changes
  // here (the next open sends it again), and the server only moves the mark forward.
  const startedAt = view?.startedAt;
  useEffect(() => {
    if (startedAt === undefined) return;
    void Promise.resolve(client.markWorkoutSeen(studentId, startedAt)).catch(() => undefined);
  }, [client, studentId, startedAt]);
  const back = () => (router.canGoBack() ? router.back() : router.replace(`/alumno/${studentId}`));
  const retry = () => {
    detail.reload();
    exercises.reload();
  };
  const stale = (detail.view?.stale ?? false) || (exercises.view?.stale ?? false);
  const fetchedAt = detail.view?.fetchedAt ?? exercises.view?.fetchedAt;

  const state =
    detail.loading || exercises.loading ? (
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
    );

  return (
    <ScreenContainer padded={false}>
      <View style={styles.topBar}>
        <IconButton round glyph="chevronLeft" label="Volver" onPress={back} />
      </View>
      {view ? (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {stale && fetchedAt ? (
            <SignalNotice nowMs={now} fetchedAt={fetchedAt} onRetry={retry} />
          ) : null}
          <WorkoutDiff
            comments={
              comments.comments.length > 0 ? (
                <View style={styles.comments}>
                  <Text variant="label" color="textSecondary">
                    Tus comentarios
                  </Text>
                  {comments.comments.map((c) => (
                    <CommentBubble
                      key={c.id}
                      comment={c}
                      nowMs={now}
                      onDelete={() => void comments.remove(c.id)}
                    />
                  ))}
                </View>
              ) : null
            }
            view={view}
            studentFirstName={studentName?.split(' ')[0] ?? 'el alumno'}
            subtitle={[
              studentName,
              workoutDayLabel(view.startedAt, now),
              view.durationSeconds !== null
                ? `${Math.max(1, Math.round(view.durationSeconds / 60))} min`
                : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          />
        </ScrollView>
      ) : (
        <View style={styles.pad}>{state}</View>
      )}
      {view ? <CommentComposer onSend={comments.send} /> : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topBar: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.sm,
    alignItems: 'flex-start',
  },
  content: { gap: space.sm + 2, paddingHorizontal: space.lg, paddingBottom: space.xxl },
  pad: { paddingHorizontal: space.lg },
  comments: { gap: space.sm, alignItems: 'stretch' },
});
