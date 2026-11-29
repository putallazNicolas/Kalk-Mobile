import { groupLabels, type GroupLabelInfo, type PlannedGroup } from '@gym/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  RestPicker,
  SheetHeader,
} from '../../../components';
import { useRepositories } from '../../../data/DataProvider';
import { useFocusAsync } from '../../../data/useFocusAsync';
import { attempt } from '../../../lib/errors';
import { ungroupWithUndo } from '../../../lib/ungroup';
import { colors, space } from '../../../theme';

const BETWEEN_EXERCISES_PRESETS = [0, 30, 60, 90] as const;
const BETWEEN_ROUNDS_PRESETS = [90, 120, 180, 240] as const;

interface Loaded {
  group: PlannedGroup;
  info: GroupLabelInfo;
}

/** Group sheet (design/S8 GroupSheet): the two rests of a group and "Desagrupar". Saves on every change. */
export default function GroupSheet() {
  const { groupId, dayId } = useLocalSearchParams<{ groupId: string; dayId: string }>();
  const repos = useRepositories();
  const { data, loading, error, reload } = useFocusAsync<Loaded | null>(async () => {
    const day = await repos.routines.getDay(dayId);
    const group = day?.groups.find((g) => g.id === groupId);
    if (!day || !group) return null;
    const info = groupLabels(day.exercises, day.groups).find((g) => g.groupId === groupId);
    return info ? { group, info } : null;
  }, [dayId, groupId]);

  let body: React.ReactNode;
  if (loading && data === undefined) body = <LoadingState />;
  else if (error && data === undefined)
    body = <ErrorState message="No pudimos cargar el grupo." onRetry={reload} />;
  else if (!data) body = <EmptyState title="Grupo no encontrado" />;
  else body = <Editor key={data.group.id} data={data} />;
  return <View style={styles.sheet}>{body}</View>;
}

function Editor({ data }: { data: Loaded }) {
  const { group, info } = data;
  const repos = useRepositories();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [between, setBetween] = useState(group.restBetweenExercisesSeconds);
  const [rounds, setRounds] = useState(group.restBetweenRoundsSeconds);
  // Writes go one after the other so a fast hold-repeat never lands out of order.
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  function save(patch: {
    restBetweenExercisesSeconds?: number;
    restBetweenRoundsSeconds?: number;
  }) {
    queue.current = queue.current.then(() =>
      attempt(() => repos.routines.updatePlannedGroup(group.id, patch)),
    );
  }

  async function ungroup() {
    await queue.current;
    const done = await ungroupWithUndo(repos, group.id, info.memberIds, () => undefined);
    if (done) router.back();
  }

  const title = `${info.kind === 'circuit' ? 'Circuito' : 'Superserie'} ${info.letter}`;
  return (
    <>
      <SheetHeader eyebrow="Descansos del grupo" title={title} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.lg }]}
        showsVerticalScrollIndicator={false}
      >
        <RestPicker
          label="Entre ejercicios"
          value={between}
          presets={BETWEEN_EXERCISES_PRESETS}
          onChange={(seconds) => {
            setBetween(seconds);
            save({ restBetweenExercisesSeconds: seconds });
          }}
        />
        <RestPicker
          label="Entre vueltas"
          value={rounds}
          presets={BETWEEN_ROUNDS_PRESETS}
          onChange={(seconds) => {
            setRounds(seconds);
            save({ restBetweenRoundsSeconds: seconds });
          }}
        />
        <Button title="Desagrupar" variant="danger" onPress={ungroup} fullWidth />
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.surfaceRaised },
  content: { gap: space.xl, paddingHorizontal: space.lg, paddingTop: space.md },
});
