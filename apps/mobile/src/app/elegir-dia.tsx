import { useRouter } from 'expo-router';
import { FlatList, StyleSheet } from 'react-native';

import {
  EmptyState,
  ErrorState,
  ListItem,
  LoadingState,
  ScreenContainer,
  Text,
} from '../components';
import { useRepositories, useServices } from '../data/DataProvider';
import { useAsync } from '../data/useAsync';
import { attempt } from '../lib/errors';
import { useStartWorkout } from '../lib/sync/useStartWorkout';
import { space } from '../theme';

export default function PickDayScreen() {
  const repos = useRepositories();
  const services = useServices();
  const router = useRouter();
  const startWorkout = useStartWorkout();
  const { data, loading, error, reload } = useAsync(() => repos.routines.getActive());

  async function start(dayId: string) {
    const started = await startWorkout(() => attempt(() => services.startWorkoutFromDay(dayId)));
    if (started)
      router.replace({
        pathname: '/entrenando/[workoutId]',
        params: {
          workoutId: started.workout.id,
          ...(started.offlineNotice ? { offlineNotice: '1' } : {}),
        },
      });
  }

  let body;
  if (loading && data === undefined) body = <LoadingState />;
  else if (error) body = <ErrorState message="No pudimos cargar los días." onRetry={reload} />;
  else if (!data || data.days.length === 0)
    body = (
      <EmptyState
        icon="routines"
        title="No hay días para elegir"
        message="Activá una rutina que tenga al menos un día."
        actionLabel="Ir a Rutinas"
        onAction={() => router.replace('/rutinas')}
      />
    );
  else
    body = (
      <FlatList
        data={data.days}
        keyExtractor={(d) => d.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <ListItem
            title={item.name}
            subtitle={`${item.exercises.length} ${item.exercises.length === 1 ? 'ejercicio' : 'ejercicios'}`}
            onPress={() => start(item.id)}
          />
        )}
      />
    );

  // The bar has no title (design/L5 option A): the title is the first thing in the content.
  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <Text variant="displayL" accessibilityRole="header" style={styles.title}>
        Elegir día
      </Text>
      {body}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  title: { marginTop: space.sm },
  list: { paddingVertical: space.md },
});
