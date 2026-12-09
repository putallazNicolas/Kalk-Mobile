import { Redirect, useLocalSearchParams } from 'expo-router';

import { OfflineStartNotice } from '../../components/account/OfflineStartNotice';
import { EmptyState, ErrorState, LoadingState, ScreenContainer } from '../../components';
import { ActiveWorkout } from '../../components/workout/ActiveWorkout';
import { useRepositories, useServices } from '../../data/DataProvider';
import { useFocusAsync } from '../../data/useFocusAsync';
import { useHistoryVersion } from '../../lib/historyVersion';
import { needsWeight } from '../../lib/weightRule';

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
