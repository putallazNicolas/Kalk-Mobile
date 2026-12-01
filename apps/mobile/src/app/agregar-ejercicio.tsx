import { normalizeText, type Exercise, type RecentExercise } from '@gym/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ErrorState,
  Icon,
  LoadingState,
  PressableScale,
  SheetHeader,
  Text,
  showUndoToast,
} from '../components';
import {
  QuickCreateInline,
  type QuickCreateValues,
} from '../components/quickAdd/QuickCreateInline';
import { RecentExerciseRow } from '../components/quickAdd/RecentExerciseRow';
import { RepeatFreeWorkoutRow } from '../components/quickAdd/RepeatFreeWorkoutRow';
import { useRepositories, useServices } from '../data/DataProvider';
import { useAsync } from '../data/useAsync';
import { attempt } from '../lib/errors';
import { haptics } from '../lib/haptics';
import { bumpHistoryVersion } from '../lib/historyVersion';
import { useSheetKeyboardPadding } from '../lib/sheetKeyboard';
import { formatLastDate, seriesLabel } from '../lib/quickAdd';
import { colors, hit, inputType, radii, space, stroke } from '../theme';

/** "Recientes" shows 8; the pool is wider so search matches can also show how they went last time. */
const RECENT_SHOWN = 8;
const RECENT_POOL = 200;
const ADDED_TOAST_MS = 3000;

/** Default group when the person skips the chips: the repo requires one (docs/DECISIONS.md). */
const DEFAULT_GROUP = 'full_body';

/**
 * QuickAddSheet (design/S7 §2, G1): "Agregar ejercicio" inside Entrenando. A focused search, the
 * recents (or matches, or "Crear «…»") and one tap adds with last time's sets and closes. "Varios"
 * opens the picker (P08), which stays as it is for building routines.
 */
export default function QuickAddSheet() {
  const { workoutId, afterOrder, groupId, groupWithId } = useLocalSearchParams<{
    workoutId: string;
    afterOrder?: string;
    /** Opened from "Agregar al grupo": the new exercise joins this group. */
    groupId?: string;
    /** Opened from "Agrupar con… · Uno nuevo": the new exercise is grouped with this one. */
    groupWithId?: string;
  }>();
  const repos = useRepositories();
  const services = useServices();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { attach: attachSheet, padding: sheetPadding } = useSheetKeyboardPadding(insets.bottom);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [focused, setFocused] = useState(false);
  const busyRef = useRef(false);

  const text = query.trim();
  const { data, loading, error, reload } = useAsync(async () => {
    const [workout, settings, recents, repeatable] = await Promise.all([
      repos.workouts.getById(workoutId),
      repos.settings.get(),
      services.getRecentExercises(RECENT_POOL),
      services.getRepeatableFreeWorkouts(2),
    ]);
    return { workout, unit: settings.unit, recents, repeatable };
  }, [workoutId]);
  const { data: matches } = useAsync<Exercise[]>(
    () => (text ? repos.exercises.list({ search: text }) : Promise.resolve([])),
    [text],
  );

  const recentById = new Map<string, RecentExercise>(
    (data?.recents ?? []).map((r) => [r.exercise.id, r]),
  );
  const emptyFree = data?.workout?.kind === 'free' && data.workout.exercises.length === 0;
  const exact = (matches ?? []).some((e) => normalizeText(e.name) === normalizeText(text));

  /** Adds one exercise after the current one, closes, and offers "Deshacer" for 3 s. */
  async function add(exercise: Exercise) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    const before = new Set(data?.workout?.exercises.map((e) => e.id));
    const updated = await attempt(() =>
      services.addExercisesToWorkout(
        workoutId,
        [exercise.id],
        afterOrder !== undefined ? { afterOrder: Number(afterOrder) } : undefined,
      ),
    );
    if (!updated) {
      busyRef.current = false;
      setBusy(false);
      return;
    }
    haptics.selection();
    const added = updated.exercises.find((e) => e.exerciseId === exercise.id && !before.has(e.id));
    if (added && (groupId || groupWithId)) {
      await attempt(() =>
        groupId
          ? repos.workouts.addToWorkoutGroup(groupId, [added.id])
          : repos.workouts.createWorkoutGroup(workoutId, [groupWithId!, added.id]),
      );
    }
    const last = recentById.get(exercise.id);
    const message = [
      `${exercise.name}: ${seriesLabel(added?.sets.length ?? 1)}`,
      last ? ` como el ${formatLastDate(last.lastDate)}` : '',
    ].join('');
    router.back();
    showUndoToast({
      message,
      tone: 'success',
      durationMs: ADDED_TOAST_MS,
      onUndo: () => {
        if (!added) return;
        void attempt(() => repos.workouts.removeWorkoutExercise(added.id)).then(bumpHistoryVersion);
      },
    });
  }

  async function createAndAdd(values: QuickCreateValues) {
    if (busyRef.current) return;
    setBusy(true);
    const created = await attempt(() =>
      repos.exercises.create({
        name: values.name,
        muscleGroup: values.muscleGroup ?? DEFAULT_GROUP,
        trackingType: values.trackingType,
        usesLoad: values.usesLoad,
      }),
    );
    setBusy(false);
    if (created) await add(created);
  }

  async function repeat(sourceId: string) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    const done = await attempt(() => services.repeatFreeWorkout(workoutId, sourceId));
    if (done) {
      haptics.selection();
      router.back();
    } else {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function openPicker() {
    router.replace({
      pathname: '/elegir-ejercicio',
      params: { workoutId, ...(afterOrder !== undefined ? { afterOrder } : {}) },
    });
  }

  const unit = data?.unit ?? 'kg';
  const row = (exercise: Exercise) => {
    const last = recentById.get(exercise.id);
    return (
      <RecentExerciseRow
        key={exercise.id}
        exercise={exercise}
        unit={unit}
        last={last ? { date: last.lastDate, sets: last.lastSets } : undefined}
        onPress={() => void add(exercise)}
      />
    );
  };

  let body;
  if (creating) {
    body = (
      <QuickCreateInline
        key="create"
        name={text}
        busy={busy}
        onSubmit={(v) => void createAndAdd(v)}
      />
    );
  } else if (loading && data === undefined) {
    body = <LoadingState />;
  } else if (error && data === undefined) {
    body = <ErrorState message="No pudimos cargar los ejercicios." onRetry={reload} />;
  } else if (text) {
    body = (
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
        {(matches ?? []).map(row)}
        {!exact ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={`Crear «${text}»`}
            onPress={() => setCreating(true)}
            style={styles.create}
          >
            <Icon name="add" size={18} color="accent" strokeWidth={2.6} />
            <Text variant="bodyStrong" color="accent" numberOfLines={1} style={styles.createText}>
              {`Crear «${text}»`}
            </Text>
          </PressableScale>
        ) : null}
      </ScrollView>
    );
  } else {
    const recents = (data?.recents ?? []).slice(0, RECENT_SHOWN);
    body = (
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
        {emptyFree && (data?.repeatable.length ?? 0) > 0 ? (
          <View style={styles.repeat}>
            <Text variant="label" style={styles.sectionLabel}>
              Repetir un entreno libre
            </Text>
            {data?.repeatable.map((option) => (
              <RepeatFreeWorkoutRow
                key={option.workout.id}
                option={option}
                onPress={() => void repeat(option.workout.id)}
              />
            ))}
          </View>
        ) : null}
        {recents.length > 0 ? (
          <>
            <Text variant="label" style={styles.sectionLabel}>
              Recientes
            </Text>
            {recents.map((r) => row(r.exercise))}
          </>
        ) : (
          <Text variant="bodyS" color="textSecondary" style={styles.hint}>
            Todavía no hay ejercicios recientes. Escribí un nombre para buscarlo o crearlo.
          </Text>
        )}
      </ScrollView>
    );
  }

  return (
    <View ref={attachSheet} style={[styles.sheet, { paddingBottom: sheetPadding }]}>
      <SheetHeader
        title="Agregar ejercicio"
        action={{
          label: 'Varios',
          accessibilityLabel: 'Elegir varios ejercicios',
          onPress: openPicker,
        }}
      />
      <View style={styles.searchRow}>
        <View style={[styles.search, focused && styles.searchFocused]}>
          <Icon name="search" size={18} color="textSecondary" />
          <TextInput
            autoFocus
            accessibilityLabel="Buscar ejercicio"
            value={query}
            onChangeText={(t) => {
              setQuery(t);
              setCreating(false);
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder="Buscar o crear"
            placeholderTextColor={colors.textDisabled}
            selectionColor={colors.accent}
            returnKeyType="search"
            autoCorrect={false}
            style={styles.searchInput}
          />
        </View>
      </View>
      <View style={styles.body}>{body}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.surfaceRaised },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
  },
  search: {
    flex: 1,
    minHeight: hit.min + space.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    backgroundColor: colors.background,
    borderWidth: stroke.regular,
    borderColor: colors.border,
    borderRadius: radii.lg,
  },
  searchFocused: { borderColor: colors.accent },
  searchInput: { ...inputType.bodyInput, flex: 1, color: colors.textPrimary },
  body: { flex: 1, paddingHorizontal: space.lg },
  list: { paddingBottom: space.lg },
  repeat: { gap: space.sm, paddingBottom: space.md },
  sectionLabel: { paddingTop: space.sm, paddingBottom: space.xs },
  hint: { paddingTop: space.lg },
  create: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.sm,
  },
  createText: { flex: 1 },
});
