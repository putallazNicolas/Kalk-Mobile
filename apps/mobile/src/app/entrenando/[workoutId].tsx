import {
  summarizePlannedSets,
  type RoutineDetail,
  type WeightUnit,
  type WorkoutDetail,
} from '@gym/core';
import { Redirect, useLocalSearchParams } from 'expo-router';

import { OfflineStartNotice } from '../../components/account/OfflineStartNotice';
import { EmptyState, ErrorState, LoadingState, ScreenContainer } from '../../components';
import { ActiveWorkout } from '../../components/workout/ActiveWorkout';
import { useRepositories, useServices } from '../../data/DataProvider';
import { useFocusAsync } from '../../data/useFocusAsync';
import { firstNameOf } from '../../lib/coach/names';
import { formatNumber, kgToUnit } from '../../lib/format';
import { useHistoryVersion } from '../../lib/historyVersion';
import { needsWeight } from '../../lib/weightRule';

/** «Lucía: 3 × 5 · 100 kg» by workout exercise id, for the exercises that come from the coach's plan. */
function coachLines(
  workout: WorkoutDetail,
  routine: RoutineDetail,
  unit: WeightUnit,
): Record<string, string> {
  const planned = new Map(routine.days.flatMap((d) => d.exercises).map((p) => [p.id, p]));
  const who = firstNameOf(routine.authorName ?? 'tu profe');
  const lines: Record<string, string> = {};
  for (const e of workout.exercises) {
    const p = e.plannedExerciseId ? planned.get(e.plannedExerciseId) : undefined;
    if (!p || p.plannedSets.length === 0) continue;
    const weights = p.plannedSets.map((s) => s.weightKg);
    const parts = [summarizePlannedSets(p)];
    if (weights.every((w) => w !== undefined && w > 0)) {
      const label = weights.map((w) => formatNumber(kgToUnit(w ?? 0, unit)));
      const same = label.every((l) => l === label[0]);
      parts.push(`${same ? label[0] : label.join(' · ')} ${unit}`);
    }
    lines[e.id] = `${who}: ${parts.join(' · ')}`;
  }
  return lines;
}

export default function WorkoutScreen() {
  const { workoutId, addFirst, offlineNotice } = useLocalSearchParams<{
    workoutId: string;
    addFirst?: string;
    offlineNotice?: string;
  }>();
  const repos = useRepositories();
  const services = useServices();
  // The QuickAddSheet's "Deshacer" changes the workout from outside this screen.
  const historyVersion = useHistoryVersion();
  const { data, loading, error, reload } = useFocusAsync(async () => {
    const [workout, settings] = await Promise.all([
      repos.workouts.getById(workoutId),
      repos.settings.get(),
    ]);
    if (!workout) return null;
    const ids = workout.exercises.map((e) => e.exerciseId);
    const exercises = await repos.exercises.getByIds(ids);
    const names = Object.fromEntries(exercises.map((e) => [e.id, e.name]));
    // A timed exercise never needs kg by its equipment: only `usesLoad` asks for it (timed below).
    const weighted = Object.fromEntries(
      exercises.map((e) => [e.id, e.trackingType !== 'time' && needsWeight(e)]),
    );
    const timed = Object.fromEntries(
      exercises
        .filter((e) => e.trackingType === 'time')
        .map((e) => [e.id, { usesLoad: e.usesLoad === true }]),
    );
    const fixedNotes = Object.fromEntries(
      exercises.filter((e) => e.notes?.trim()).map((e) => [e.id, e.notes as string]),
    );
    const prevEntries = await Promise.all(
      ids.map(
        async (id) =>
          [id, await services.getPreviousPerformance(id, { excludeWorkoutId: workoutId })] as const,
      ),
    );
    // Historical best e1RM per exercise (finished workouts only): the bar for the live PR badge.
    const bestEntries = await Promise.all(
      ids.map(async (id) => {
        const points = await services.getExerciseProgress(id);
        return [id, points.reduce((max, p) => Math.max(max, p.bestE1rmKg), 0)] as const;
      }),
    );
    const routine = workout.routineId ? await repos.routines.getById(workout.routineId) : null;
    return {
      workout,
      settings,
      names,
      weighted,
      timed,
      fixedNotes,
      previous: Object.fromEntries(prevEntries),
      bests: Object.fromEntries(bestEntries),
      routineName: routine?.name,
      coach:
        routine?.readOnly === true
          ? {
              name: routine.authorName ?? 'tu profe',
              lines: coachLines(workout, routine, settings.unit),
            }
          : undefined,
    };
  }, [workoutId, historyVersion]);

  if (loading && data === undefined)
    return (
      <ScreenContainer>
        <LoadingState />
      </ScreenContainer>
    );
  if (error)
    return (
      <ScreenContainer>
        <ErrorState message="No pudimos cargar el entrenamiento." onRetry={reload} />
      </ScreenContainer>
    );
  if (!data)
    return (
      <ScreenContainer>
        <EmptyState title="Entrenamiento no encontrado" />
      </ScreenContainer>
    );
  if (data.workout.finishedAt)
    return <Redirect href={{ pathname: '/resumen/[workoutId]', params: { workoutId } }} />;

  return (
    <>
      <ActiveWorkout
        initial={data.workout}
        openAddOnStart={addFirst === '1'}
        names={data.names}
        notes={data.fixedNotes}
        previous={data.previous}
        bests={data.bests}
        routineName={data.routineName}
        coach={data.coach}
        unit={data.settings.unit}
        restTimerEnabled={data.settings.restTimerEnabled}
        needsWeight={data.weighted}
        timed={data.timed}
        restNotifications={data.settings.restNotifications}
      />
      {offlineNotice === '1' ? <OfflineStartNotice /> : null}
    </>
  );
}
