import {
  listNewPrograms,
  summarizePlannedSets,
  type DomainServices,
  type Repositories,
  type WeightUnit,
  type WorkoutListItem,
} from '@gym/core';
import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import {
  Banner,
  Button,
  Card,
  ErrorState,
  LoadingState,
  PressableScale,
  ScreenContainer,
  Text,
} from '../../components';
// Not in the barrel: it pulls in gesture-handler, which the screens that do not swipe never load.
import { SwipeHint } from '../../components/SwipeHint';
import { GuestAllowance } from '../../components/account/GuestAllowance';
import { SwipeToDelete, deleteAccessibility } from '../../components/SwipeToDelete';
import { FreeWorkoutRow } from '../../components/home/FreeWorkoutRow';
import { HomeEmpty } from '../../components/home/HomeEmpty';
import { Icon } from '../../components/icons';
import { InfoTag } from '../../components/InfoTag';
import {
  HoyHeader,
  type Headline,
  type HeadlinePr,
  type WeekProgress,
} from '../../components/home/HoyHeader';
import { NewProgramCard } from '../../components/coach/NewProgramCard';
import { commentersByWorkout } from '../../lib/coach/commenters';
import { TodayCard } from '../../components/home/TodayCard';
import { useRepositories, useServices } from '../../data/DataProvider';
import { useHint } from '../../data/useHint';
import { useFocusAsync } from '../../data/useFocusAsync';
import { useSettings } from '../../data/useSettings';
import { attempt } from '../../lib/errors';
import {
  formatDate,
  formatDayMonthShort,
  formatDurationHuman,
  formatNumber,
  formatStartedAt,
  formatWeekdayShort,
  kgToUnit,
} from '../../lib/format';
import { formatSet } from '../../lib/formatSet';
import { deleteFinishedWorkout } from '../../lib/deleteWorkout';
import { useHistoryVersion } from '../../lib/historyVersion';
import { RECENT_PR_DAYS, inProgressLine, lastWorkoutLine } from '../../lib/hoyHeadline';
import { guestRemaining, marginNotice, shouldShowSignalGate } from '../../lib/sync/margin';
import { SyncIndicator } from '../../components/sync/SyncIndicator';
import { useSyncSnapshot } from '../../lib/sync/SyncProvider';
import { transferInProgress, transferResume } from '../../lib/sync/transfer';
import { useStartWorkout } from '../../lib/sync/useStartWorkout';
import { useNow } from '../../lib/useNow';
import { colors, radii, space, stroke } from '../../theme';

interface RecentPr {
  exerciseName: string;
  weightKg: number;
  reps: number;
}

/**
 * The most recent personal record of the last 14 days, with the set that made it (design/L5:
 * "PR 140 × 5 en sentadilla"). Uses the workout summaries of the core; no new data.
 */
async function findRecentPr(
  repos: Repositories,
  services: DomainServices,
  now: Date,
): Promise<RecentPr | undefined> {
  const since = new Date(now.getTime() - RECENT_PR_DAYS * 86_400_000).toISOString();
  const finished = await repos.workouts.listFinished({ since });
  for (const workout of finished) {
    const summary = await services.getWorkoutSummary(workout.id);
    for (const record of summary.personalRecords) {
      const best = summary.exercises.find((e) => e.exerciseId === record.exerciseId)?.bestSet;
      if (best)
        return { exerciseName: record.exerciseName, weightKg: best.weightKg, reps: best.reps };
    }
  }
  return undefined;
}

function RecentRow({
  item,
  unit,
  commented,
  onPress,
  onDelete,
  onSwipe,
}: {
  item: WorkoutListItem;
  unit: WeightUnit;
  /** «Lucía comentó»: a coach comment not opened yet. */
  commented?: string;
  onPress: () => void;
  onDelete: () => void;
  onSwipe: () => void;
}) {
  const started = new Date(item.workout.startedAt);
  const weekday = formatWeekdayShort(started);
  return (
    <SwipeToDelete
      onDelete={onDelete}
      onSwipe={onSwipe}
      testID={`swipe-workout-${item.workout.id}`}
    >
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`${item.workout.name}, ${formatDate(started)}, ${formatDurationHuman(item.durationSeconds)}`}
        {...deleteAccessibility('Eliminar', onDelete)}
        onPress={onPress}
        style={styles.recent}
      >
        <View style={styles.dateBlock}>
          <Text variant="numM">{started.getDate()}</Text>
          <Text variant="label">{weekday}</Text>
        </View>
        <View style={styles.recentText}>
          <View style={styles.recentName}>
            <Text variant="bodyMSemi" numberOfLines={1} style={styles.recentNameText}>
              {item.workout.name}
            </Text>
            {item.workout.kind === 'free' ? <InfoTag label="Libre" /> : null}
            {commented ? (
              <View style={styles.commented}>
                <View style={styles.commentedDot} />
                <Text variant="pill" color="accent" numberOfLines={1}>
                  {commented}
                </Text>
              </View>
            ) : null}
            {item.workout.onlyInAccount === true ? (
              <View accessibilityLabel="Está en tu cuenta" accessible>
                <Icon name="cloud" size={14} color="textTertiary" />
              </View>
            ) : null}
          </View>
          <Text variant="caption">{formatDurationHuman(item.durationSeconds)}</Text>
        </View>
        <Text variant="numMd">
          {formatNumber(kgToUnit(item.volumeKg, unit), 0)}
          <Text variant="caption"> {unit}</Text>
        </Text>
      </PressableScale>
    </SwipeToDelete>
  );
}

export default function HoyScreen() {
  const repos = useRepositories();
  const services = useServices();
  const router = useRouter();
  const settings = useSettings();
  const startWorkout = useStartWorkout();
  const sync = useSyncSnapshot();
  const margin = marginNotice(sync);
  const swipeHint = useHint('swipeWorkout');
  // A delete or an undo (also from the Resumen) changes the history under this screen.
  const historyVersion = useHistoryVersion();
  const { data, loading, error, reload } = useFocusAsync(async () => {
    const [
      inProgress,
      routines,
      active,
      suggested,
      recent,
      finished,
      weekly,
      recentPr,
      newPrograms,
    ] = await Promise.all([
      repos.workouts.getInProgress(),
      repos.routines.list(),
      repos.routines.getActive(),
      services.getSuggestedNextDay(),
      services.getRecentWorkouts(3),
      repos.workouts.listFinished({ limit: 100 }),
      services.getWeeklyStats(1),
      findRecentPr(repos, services, new Date()),
      listNewPrograms(repos),
    ]);
    const commented = await commentersByWorkout(
      repos,
      recent.map((r) => r.workout.id),
    );
    const inProgressDetail = inProgress ? await repos.workouts.getById(inProgress.id) : null;
    const lastForRoutine = active
      ? await repos.workouts.getLastFinishedForRoutine(active.id)
      : null;
    const lastSameDay = suggested ? finished.find((w) => w.dayId === suggested.day.id) : undefined;
    return {
      inProgress,
      inProgressDetail,
      routineCount: routines.length,
      active,
      suggested,
      recent,
      lastSameDay,
      lastForRoutine,
      workoutsThisWeek: weekly[0]?.workouts ?? 0,
      recentPr,
      newPrograms,
      commented,
    };
  }, [historyVersion]);

  const nowMs = useNow();
  const now = new Date(nowMs);

  async function createFirstRoutine() {
    const routine = await attempt(() => repos.routines.create({ name: 'Mi rutina' }));
    if (routine)
      router.push({ pathname: '/rutina/[routineId]', params: { routineId: routine.id } });
  }

  /** "Entreno libre" (design/F1 2A/2B): an empty workout, exercises are added on the fly. */
  async function startFree() {
    const started = await startWorkout(() => attempt(() => services.startFreeWorkout()));
    // `addFirst`: Entrenando opens the QuickAddSheet right away (design/G1-3).
    if (started)
      router.push({
        pathname: '/entrenando/[workoutId]',
        params: {
          workoutId: started.workout.id,
          addFirst: '1',
          ...(started.offlineNotice ? { offlineNotice: '1' } : {}),
        },
      });
  }

  async function start(dayId: string) {
    const started = await startWorkout(() => attempt(() => services.startWorkoutFromDay(dayId)));
    if (started)
      router.push({
        pathname: '/entrenando/[workoutId]',
        params: {
          workoutId: started.workout.id,
          ...(started.offlineNotice ? { offlineNotice: '1' } : {}),
        },
      });
  }

  // "Volvió la señal" (design/A7 phone 5): a workout was started offline over the allowance, and
  // now there is signal. Once per opening; a workout in progress is never interrupted.
  const askedAgain = useRef(false);
  const signalGate = shouldShowSignalGate(sync);
  const hasInProgress = data?.inProgress != null;
  useEffect(() => {
    if (!signalGate || data === undefined || hasInProgress || askedAgain.current) return;
    askedAgain.current = true;
    router.push({ pathname: '/cuenta/pedido', params: { variant: 'senal' } });
  }, [signalGate, data, hasInProgress, router]);

  // The app was closed mid-upload or mid-download (or the join of two phones finished while it
  // was away): back to A4, where it left off. Once per opening, only at the start.
  const inTransfer = transferInProgress(sync);
  const mergedPending = sync.merged !== undefined;
  useEffect(() => {
    if (transferResume.checked || data === undefined) return;
    transferResume.checked = true;
    if (inTransfer || mergedPending)
      router.push({ pathname: '/cuenta/datos', params: { reabierta: '1' } });
  }, [data, inTransfer, mergedPending, router]);

  // First use: no routines and nothing trained. With free workouts in the history, Hoy shows them.
  const isEmpty =
    data !== undefined && data.routineCount === 0 && !data.inProgress && data.recent.length === 0;

  // The headline says what is due (design/L5, option 1; S5 box "22:30", point 4).
  let headline: Headline | undefined;
  if (data?.inProgress) {
    const detail = data.inProgressDetail;
    const total = detail?.exercises.length ?? 0;
    const done = detail
      ? detail.exercises.filter((e) => e.sets.length > 0 && e.sets.every((s) => s.completed)).length
      : 0;
    headline = {
      label: 'Quedó a medias',
      title: data.inProgress.name,
      support: inProgressLine(done, total, new Date(data.inProgress.startedAt), now),
    };
  } else if (data && (isEmpty || data.routineCount === 0)) {
    headline = {
      label: 'Primer paso',
      title: 'Armá tu rutina',
      support: 'Tarda dos minutos. Después, cada día te dice qué toca.',
    };
  } else if (data?.suggested) {
    const pr: HeadlinePr | undefined = data.recentPr
      ? {
          set: formatSet(data.recentPr, settings.unit),
          exercise: data.recentPr.exerciseName,
        }
      : undefined;
    const lastAt = data.lastForRoutine?.finishedAt ?? data.lastForRoutine?.startedAt;
    headline = {
      label: 'Hoy toca',
      title: data.suggested.day.name,
      support: lastWorkoutLine(lastAt ? new Date(lastAt) : undefined, now),
      pr,
    };
  } else if (data) {
    // Routines exist, but none is active or the active one has no days (not drawn in L5).
    headline = {
      label: 'Primer paso',
      title: data.active ? 'Sumale días' : 'Elegí tu rutina',
      support: data.active
        ? 'Tu rutina activa todavía no tiene días.'
        : 'Marcá una rutina como activa para ver qué toca cada día.',
    };
  }
  const week: WeekProgress | undefined =
    headline && data?.active && data.active.days.length > 0
      ? { done: data.workoutsThisWeek, planned: data.active.days.length }
      : undefined;

  let body;
  if (loading && !data) body = <LoadingState />;
  else if (error && !data)
    body = <ErrorState message="No pudimos cargar tu día." onRetry={reload} />;
  else if (data && isEmpty)
    body = (
      <ScrollView contentContainerStyle={styles.emptyContent} showsVerticalScrollIndicator={false}>
        <HomeEmpty
          onCreateRoutine={createFirstRoutine}
          onFreeWorkout={startFree}
          onImport={() => router.push('/perfil')}
        />
      </ScrollView>
    );
  else if (data) {
    const { inProgress, inProgressDetail, active, suggested, recent, lastSameDay } = data;
    const finishedCount = inProgressDetail
      ? inProgressDetail.exercises.filter(
          (e) => e.sets.length > 0 && e.sets.every((s) => s.completed),
        ).length
      : 0;
    const bannerSubtitle = inProgress
      ? [
          inProgress.name,
          `empezado ${formatStartedAt(inProgress.startedAt, now)}`,
          inProgressDetail
            ? `${finishedCount} de ${inProgressDetail.exercises.length} ${inProgressDetail.exercises.length === 1 ? 'ejercicio' : 'ejercicios'}`
            : undefined,
        ]
          .filter(Boolean)
          .join(' · ')
      : undefined;
    const plannedByIndex = suggested?.day.exercises ?? [];
    const todayExercises = suggested
      ? suggested.exercises.map((e, i) => ({
          name: e.name,
          summary: plannedByIndex[i] ? summarizePlannedSets(plannedByIndex[i]) : '',
        }))
      : [];

    body = (
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {margin ? (
          <GuestAllowance
            remaining={guestRemaining(sync)}
            onPress={() => router.push('/cuenta/bienvenida')}
          />
        ) : null}
        {inProgress ? (
          <Banner
            title="Continuar entrenamiento"
            subtitle={bannerSubtitle}
            onPress={() =>
              router.push({
                pathname: '/entrenando/[workoutId]',
                params: { workoutId: inProgress.id },
              })
            }
          />
        ) : null}

        {data.newPrograms.map((program) => (
          <NewProgramCard
            key={program.id}
            routine={program}
            replaces={active?.name}
            onView={() =>
              router.push({ pathname: '/rutina/[routineId]', params: { routineId: program.id } })
            }
            onStart={async () => {
              await attempt(() => repos.routines.setActive(program.id));
              reload();
            }}
          />
        ))}

        {suggested ? (
          <TodayCard
            caption={`Día ${suggested.day.order + 1} de ${active?.days.length ?? 1} · ${suggested.routine.name}`}
            dayName={suggested.day.name}
            exercises={todayExercises}
            totalSets={plannedByIndex.reduce((n, e) => n + e.plannedSets.length, 0)}
            lastTime={lastSameDay ? formatDayMonthShort(lastSameDay.startedAt) : undefined}
            blocked={inProgress !== null}
            onStart={() => start(suggested.day.id)}
            onPickDay={() => router.push('/elegir-dia')}
          />
        ) : data.routineCount > 0 ? (
          <Card>
            <Text variant="bodyS">
              {active
                ? 'Agregale días y ejercicios para poder entrenar.'
                : 'Elegí una rutina y marcala como activa para ver tu entrenamiento de hoy.'}
            </Text>
            <Button
              title={active ? 'Armar rutina' : 'Ir a Rutinas'}
              size="lg"
              onPress={() =>
                active
                  ? router.push({
                      pathname: '/rutina/[routineId]',
                      params: { routineId: active.id },
                    })
                  : router.push('/rutinas')
              }
            />
          </Card>
        ) : (
          // Only free workouts so far: the first routine is still one tap away.
          <Card>
            <Button
              title="Armá tu primera rutina"
              size="lg"
              icon="add"
              onPress={createFirstRoutine}
            />
          </Card>
        )}

        {/* Hidden while a workout is in progress: only one at a time (the banner continues it). */}
        {inProgress ? null : <FreeWorkoutRow onPress={startFree} />}

        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <Text variant="label" style={styles.sectionLabel}>
              Últimos entrenamientos
            </Text>
            {recent.length > 0 && swipeHint.visible ? (
              <SwipeHint compact text="Deslizá para eliminar" onDismiss={swipeHint.dismiss} />
            ) : null}
          </View>
          {recent.length === 0 ? (
            <Text variant="caption">
              Cuando termines tu primer entrenamiento va a aparecer acá.
            </Text>
          ) : (
            <View style={styles.recentList}>
              {recent.map((r) => (
                <RecentRow
                  key={r.workout.id}
                  item={r}
                  unit={settings.unit}
                  commented={data.commented[r.workout.id]}
                  onPress={() =>
                    router.push({
                      pathname: '/resumen/[workoutId]',
                      params: { workoutId: r.workout.id },
                    })
                  }
                  onSwipe={swipeHint.dismiss}
                  onDelete={() =>
                    void deleteFinishedWorkout(
                      { repos, services, unit: settings.unit },
                      r.workout.id,
                    )
                  }
                />
              ))}
            </View>
          )}
        </View>
      </ScrollView>
    );
  }

  return (
    <ScreenContainer>
      <HoyHeader
        headline={headline}
        week={week}
        trailing={<SyncIndicator duringWorkout={hasInProgress} />}
      />
      <View style={styles.body}>{body}</View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  commented: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: space.xs },
  commentedDot: { width: 8, height: 8, borderRadius: radii.pill, backgroundColor: colors.accent },
  recentName: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 2 },
  recentNameText: { flexShrink: 1 },
  body: { flex: 1 },
  content: { gap: space.md, paddingBottom: space.xl },
  emptyContent: { paddingBottom: space.xl },
  section: { marginTop: space.sm, gap: space.sm },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionLabel: { paddingTop: space.xs },
  recentList: { gap: space.xs + 2 },
  recent: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingRight: space.md + 2,
    borderRadius: radii.lg - 2,
    backgroundColor: colors.surface,
  },
  dateBlock: {
    width: 52,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    borderRightWidth: stroke.hairline,
    borderRightColor: colors.divider,
  },
  recentText: { flex: 1 },
});
