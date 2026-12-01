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
  Text,
} from '../../../components';
import { useRepositories } from '../../../data/DataProvider';
import { useFocusAsync } from '../../../data/useFocusAsync';
import { attempt } from '../../../lib/errors';
import { ungroupWithUndo } from '../../../lib/ungroup';
import { colors, radii, space, stroke } from '../../../theme';

const BETWEEN_EXERCISES_PRESETS = [0, 30, 60, 90] as const;
const BETWEEN_ROUNDS_PRESETS = [90, 120, 180, 240] as const;

interface Loaded {
  group: PlannedGroup;
  info: GroupLabelInfo;
  /** Member names in group order (A1, A2…). */
  names: string[];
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
    if (!info) return null;
    const exercises = await repos.exercises.getByIds(day.exercises.map((e) => e.exerciseId));
    const byId = new Map(exercises.map((e) => [e.id, e.name]));
    const names = info.memberIds.map((id) => {
      const planned = day.exercises.find((e) => e.id === id);
      return (planned && byId.get(planned.exerciseId)) ?? 'Ejercicio';
    });
    return { group, info, names };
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
  const { group, info, names } = data;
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

  const kind = `${info.kind === 'circuit' ? 'Circuito' : 'Superserie'} ${info.letter}`;
  const count = info.memberIds.length;
  const first = info.memberLabels[info.memberIds[0] ?? ''] ?? `${info.letter}1`;
  const last = info.memberLabels[info.memberIds[count - 1] ?? ''] ?? `${info.letter}${count}`;
  return (
    <>
      <SheetHeader eyebrow={`${kind} · ${count} ejercicios`} title={names.join(' + ')} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.lg }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>
          <RestPicker
            label={`Entre ejercicios · de ${first} a ${last}`}
            value={between}
            presets={BETWEEN_EXERCISES_PRESETS}
            zeroLabel="0:00"
            onCard
            onChange={(seconds) => {
              setBetween(seconds);
              save({ restBetweenExercisesSeconds: seconds });
            }}
          />
        </View>
        <View style={styles.card}>
          <RestPicker
            label={`Entre vueltas · después de ${last}`}
            value={rounds}
            presets={BETWEEN_ROUNDS_PRESETS}
            zeroLabel="0:00"
            onCard
            onChange={(seconds) => {
              setRounds(seconds);
              save({ restBetweenRoundsSeconds: seconds });
            }}
          />
        </View>
        <Text variant="caption" color="textTertiary">
          Mientras están agrupados, el descanso de cada ejercicio no se usa (se guarda y vuelve si
          desagrupás). «0:00» = pasás directo al siguiente.
        </Text>
        <View style={styles.spacer} />
        <Button title="Desagrupar" variant="dangerGhost" icon="trash" onPress={ungroup} />
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.surfaceRaised },
  content: { flexGrow: 1, gap: space.md, paddingHorizontal: space.lg, paddingTop: space.md },
  card: {
    padding: space.md,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
  },
  spacer: { flex: 1, minHeight: space.lg },
});
