import {
  DEFAULT_REST_BETWEEN_EXERCISES_SECONDS,
  DEFAULT_REST_BETWEEN_ROUNDS_SECONDS,
  MAX_GROUP_SIZE,
  groupLabels,
  type WorkoutDetail,
  type WorkoutExerciseDetail,
} from '@gym/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  Button,
  EmptyState,
  ErrorState,
  GroupBadge,
  LoadingState,
  RestPicker,
  SelectCheck,
  SheetHeader,
  Text,
} from '../components';
import { useRepositories } from '../data/DataProvider';
import { useFocusAsync } from '../data/useFocusAsync';
import { attempt } from '../lib/errors';
import { formatClock } from '../lib/format';
import { colors, hit, radii, space, stroke } from '../theme';

const BETWEEN_EXERCISES_PRESETS = [0, 30, 60, 90] as const;
const BETWEEN_ROUNDS_PRESETS = [90, 120, 180, 240] as const;

type Mode = 'new' | 'add' | 'rests';

interface Loaded {
  workout: WorkoutDetail;
  names: Record<string, string>;
}

/**
 * GroupWithSheet (design/S8 §3, SS3): "Agrupar con…" an exercise of the workout, "Agregar al
 * grupo" and "Cambiar descansos". Works in routine and free workouts alike.
 */
export default function GroupWithSheet() {
  const { workoutId, mode, exerciseId, groupId } = useLocalSearchParams<{
    workoutId: string;
    mode: Mode;
    exerciseId?: string;
    groupId?: string;
  }>();
  const repos = useRepositories();
  const { data, loading, error, reload } = useFocusAsync<Loaded | null>(async () => {
    const workout = await repos.workouts.getById(workoutId);
    if (!workout) return null;
    const list = await repos.exercises.getByIds(workout.exercises.map((e) => e.exerciseId));
    return { workout, names: Object.fromEntries(list.map((e) => [e.id, e.name])) };
  }, [workoutId]);

  let body: React.ReactNode;
  if (loading && data === undefined) body = <LoadingState />;
  else if (error && data === undefined)
    body = <ErrorState message="No pudimos cargar el entrenamiento." onRetry={reload} />;
  else if (!data) body = <EmptyState title="Entrenamiento no encontrado" />;
  else
    body = (
      <Editor
        key={data.workout.id}
        data={data}
        mode={mode}
        exerciseId={exerciseId}
        groupId={groupId}
      />
    );
  return <View style={styles.sheet}>{body}</View>;
}

function Editor({
  data,
  mode,
  exerciseId,
  groupId,
}: {
  data: Loaded;
  mode: Mode;
  exerciseId?: string;
  groupId?: string;
}) {
  const { workout, names } = data;
  const repos = useRepositories();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const group = groupId ? workout.groups.find((g) => g.id === groupId) : undefined;
  const info = groupLabels(workout.exercises, workout.groups).find((g) => g.groupId === groupId);
  const base = exerciseId ? workout.exercises.find((e) => e.id === exerciseId) : undefined;
  const members = group ? workout.exercises.filter((e) => e.groupId === group.id) : [];
  const [selected, setSelected] = useState<string[]>([]);
  const [between, setBetween] = useState(
    group?.restBetweenExercisesSeconds ?? DEFAULT_REST_BETWEEN_EXERCISES_SECONDS,
  );
  const [rounds, setRounds] = useState(
    group?.restBetweenRoundsSeconds ?? DEFAULT_REST_BETWEEN_ROUNDS_SECONDS,
  );
  const [open, setOpen] = useState<'between' | 'rounds' | null>(null);
  const [busy, setBusy] = useState(false);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const nameOf = (e: WorkoutExerciseDetail) => names[e.exerciseId] ?? 'Ejercicio';
  // Any exercise that is not in a group (and not skipped) can join, started or not: its done sets
  // count as its first rounds (S8 §7).
  const candidates = workout.exercises.filter(
    (e) => e.groupId === undefined && !e.skipped && e.id !== base?.id,
  );
  const room = mode === 'add' ? MAX_GROUP_SIZE - members.length : MAX_GROUP_SIZE - 1;

  function toggle(id: string) {
    setSelected((cur) =>
      cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= room ? cur : [...cur, id],
    );
  }

  const ordered = workout.exercises.filter((e) => selected.includes(e.id)).map((e) => e.id);

  async function confirm() {
    setBusy(true);
    const ok = await attempt(async () => {
      if (mode === 'add' && group) await repos.workouts.addToWorkoutGroup(group.id, ordered);
      else if (base)
        await repos.workouts.createWorkoutGroup(workout.id, [base.id, ...ordered], {
          restBetweenExercisesSeconds: between,
          restBetweenRoundsSeconds: rounds,
        });
      return true;
    });
    setBusy(false);
    if (ok) router.back();
  }

  function addNew() {
    const anchor = mode === 'add' ? members[members.length - 1] : base;
    router.replace({
      pathname: '/agregar-ejercicio',
      params: {
        workoutId: workout.id,
        ...(anchor ? { afterOrder: String(anchor.order) } : {}),
        ...(mode === 'add' && group ? { groupId: group.id } : {}),
        ...(mode === 'new' && base ? { groupWithId: base.id } : {}),
      },
    });
  }

  function saveRests(patch: {
    restBetweenExercisesSeconds?: number;
    restBetweenRoundsSeconds?: number;
  }) {
    if (!group) return;
    queue.current = queue.current.then(() =>
      attempt(() => repos.workouts.updateWorkoutGroup(group.id, patch)),
    );
  }

  if (mode === 'rests') {
    if (!group || !info) return <EmptyState title="Grupo no encontrado" />;
    return (
      <>
        <SheetHeader
          eyebrow="Descansos del grupo"
          title={`${info.kind === 'circuit' ? 'Circuito' : 'Superserie'} ${info.letter}`}
        />
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.lg }]}
        >
          <RestPicker
            label="Entre ejercicios"
            value={between}
            presets={BETWEEN_EXERCISES_PRESETS}
            onChange={(s) => {
              setBetween(s);
              saveRests({ restBetweenExercisesSeconds: s });
            }}
          />
          <RestPicker
            label="Entre vueltas"
            value={rounds}
            presets={BETWEEN_ROUNDS_PRESETS}
            onChange={(s) => {
              setRounds(s);
              saveRests({ restBetweenRoundsSeconds: s });
            }}
          />
        </ScrollView>
      </>
    );
  }

  const anchorRows = mode === 'add' ? members : base ? [base] : [];
  const count = anchorRows.length + selected.length;
  return (
    <>
      <SheetHeader
        eyebrow={mode === 'add' ? 'Agregar al grupo' : 'Agrupar con…'}
        title={
          mode === 'add' && info
            ? `${info.kind === 'circuit' ? 'Circuito' : 'Superserie'} ${info.letter}`
            : base
              ? nameOf(base)
              : ''
        }
      />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.lg }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.list}>
          {anchorRows.map((e, i) => (
            <View key={e.id} style={styles.row}>
              <GroupBadge label={mode === 'add' ? (info?.memberLabels[e.id] ?? '') : `${i + 1}`} />
              <Text variant="bodyM" numberOfLines={1} style={styles.flex}>
                {nameOf(e)}
              </Text>
              <Text variant="caption" color="textTertiary" numberOfLines={1} style={styles.caption}>
                {mode === 'add' ? 'En el grupo' : 'Este ejercicio'}
              </Text>
            </View>
          ))}
          {candidates.map((e) => {
            const on = selected.includes(e.id);
            const done = e.sets.filter((s) => s.completed).length;
            return (
              <Pressable
                key={e.id}
                accessibilityRole="checkbox"
                accessibilityLabel={nameOf(e)}
                accessibilityState={{ checked: on }}
                onPress={() => toggle(e.id)}
                style={[styles.row, on && styles.rowOn]}
              >
                <SelectCheck selected={on} />
                <Text variant="bodyM" numberOfLines={1} style={styles.flex}>
                  {nameOf(e)}
                </Text>
                <Text
                  variant="caption"
                  color="textTertiary"
                  numberOfLines={1}
                  style={styles.caption}
                >
                  {done > 0 ? `${done}/${e.sets.length} hechas` : `${e.sets.length} series`}
                </Text>
              </Pressable>
            );
          })}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Uno nuevo"
            onPress={addNew}
            style={styles.row}
          >
            <Text variant="bodyStrong" color="accent">
              + Uno nuevo
            </Text>
          </Pressable>
        </View>

        {mode === 'new' ? (
          <View style={styles.rests}>
            <Text variant="label">Descansos</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Entre ejercicios ${formatClock(between)}`}
              onPress={() => setOpen(open === 'between' ? null : 'between')}
              style={styles.restRow}
            >
              <Text variant="bodyM" style={styles.flex}>
                Entre ejercicios
              </Text>
              <Text variant="numMd">{formatClock(between)}</Text>
            </Pressable>
            {open === 'between' ? (
              <RestPicker
                label="Entre ejercicios"
                value={between}
                presets={BETWEEN_EXERCISES_PRESETS}
                onChange={setBetween}
              />
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Entre vueltas ${formatClock(rounds)}`}
              onPress={() => setOpen(open === 'rounds' ? null : 'rounds')}
              style={styles.restRow}
            >
              <Text variant="bodyM" style={styles.flex}>
                Entre vueltas
              </Text>
              <Text variant="numMd">{formatClock(rounds)}</Text>
            </Pressable>
            {open === 'rounds' ? (
              <RestPicker
                label="Entre vueltas"
                value={rounds}
                presets={BETWEEN_ROUNDS_PRESETS}
                onChange={setRounds}
              />
            ) : null}
          </View>
        ) : null}

        <Button
          title={mode === 'add' ? `Agregar (${selected.length})` : `Agrupar (${count})`}
          size="lg"
          disabled={selected.length === 0}
          loading={busy}
          onPress={() => void confirm()}
        />
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.surfaceRaised },
  content: { gap: space.xl, paddingHorizontal: space.lg, paddingTop: space.md },
  flex: { flex: 1 },
  caption: { flexShrink: 1, maxWidth: '40%' },
  list: { gap: space.xs },
  row: {
    minHeight: hit.row,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
  },
  rowOn: { borderColor: colors.accentBorder },
  rests: { gap: space.sm },
  restRow: {
    minHeight: hit.row,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.md,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
  },
});
