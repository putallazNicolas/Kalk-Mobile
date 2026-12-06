import {
  EQUIPMENT,
  EQUIPMENT_LABELS,
  EXERCISE_NAME_MAX_LENGTH,
  MUSCLE_GROUPS,
  MOVEMENT_PATTERNS,
  MUSCLE_GROUP_LABELS,
  type Equipment,
  type Exercise,
  type MovementPattern,
  type MuscleGroup,
  type TrackingType,
} from '@gym/core';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, {
  FadeIn,
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useRepositories, useServices } from '../data/DataProvider';
import { useAsync } from '../data/useAsync';
import { attempt } from '../lib/errors';
import { haptics } from '../lib/haptics';
import { MOVEMENT_LABELS } from '../lib/movement';
import { colors, hit, inputHeight, inputType, motion, radii, space, stroke } from '../theme';
import { useKeyboardHeight } from '../lib/useKeyboardHeight';

import { Button } from './Button';
import { Chip } from './Chip';
import { confirm } from './ConfirmDialog';
import { ErrorState } from './ErrorState';
import { Icon } from './icons';
import { LoadingState } from './LoadingState';
import { PressableScale } from './PressableScale';
import { ScreenContainer } from './ScreenContainer';
import { Text } from './Text';
import { TrackingTypeControl } from './TrackingTypeControl';

interface ExerciseFormProps {
  /** Present when editing a custom exercise; absent when creating. */
  exerciseId?: string;
  /** The day Elegir ejercicio was opened for; handed back so the picker can restore itself. */
  dayId?: string;
  /** Same for the add-to-workout mode: the workout in progress and where the exercises enter. */
  workoutId?: string;
  afterOrder?: string;
  /** Replace mode: the workout exercise the picked one takes the place of. */
  replaceId?: string;
  /** Prefill for a new exercise (the search text that found nothing). */
  initialName?: string;
}

/**
 * CreateExerciseScreen (design/P08b): name + primary group are enough; "Más detalles" holds the
 * secondary groups, equipment and technique notes. Editing reuses it with the data loaded.
 * On save it goes back to Elegir ejercicio with the saved id, which the picker pre-selects.
 */
export function ExerciseForm({
  exerciseId,
  dayId,
  workoutId,
  afterOrder,
  replaceId,
  initialName,
}: ExerciseFormProps) {
  const repos = useRepositories();
  const { data, loading, error, reload } = useAsync(
    () => (exerciseId ? repos.exercises.getById(exerciseId) : Promise.resolve(null)),
    [exerciseId],
  );

  if (exerciseId && loading && data === undefined) {
    return (
      <ScreenContainer edges={['left', 'right']}>
        <LoadingState />
      </ScreenContainer>
    );
  }
  if (exerciseId && (error || !data || data.archived)) {
    return (
      <ScreenContainer edges={['left', 'right']}>
        <ErrorState
          message={
            error
              ? 'No pudimos cargar el ejercicio.'
              : 'Este ejercicio no se puede editar: ya no está en tu lista.'
          }
          onRetry={error ? reload : undefined}
        />
      </ScreenContainer>
    );
  }
  return (
    <FormBody
      exercise={data ?? undefined}
      dayId={dayId}
      workoutId={workoutId}
      afterOrder={afterOrder}
      replaceId={replaceId}
      initialName={initialName}
    />
  );
}

/** Dialog before converting the history of an exercise between reps and seconds (S7 §4). */
function confirmConversion(name: string, count: number, to: TrackingType): Promise<boolean> {
  const toTime = to === 'time';
  const sets = count === 1 ? 'Tu serie' : `Tus ${count} series`;
  const saved = count === 1 ? 'guardó' : 'guardaron';
  return confirm({
    title: toTime ? 'Cambiar a tiempo' : 'Cambiar a repeticiones',
    message: toTime
      ? `${sets} de ${name} ${saved} reps. ¿${count === 1 ? 'La tomamos' : 'Las tomamos'} como segundos?`
      : `${sets} de ${name} ${saved} segundos. ¿${count === 1 ? 'La tomamos' : 'Los tomamos'} como repeticiones?`,
    confirmLabel: 'Cambiar',
    cancelLabel: 'Cancelar',
  });
}

function FormBody({
  exercise,
  dayId,
  workoutId,
  afterOrder,
  replaceId,
  initialName,
}: {
  exercise?: Exercise;
  dayId?: string;
  workoutId?: string;
  afterOrder?: string;
  /** Replace mode: the workout exercise the picked one takes the place of. */
  replaceId?: string;
  initialName?: string;
}) {
  const repos = useRepositories();
  const services = useServices();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const reduced = useReducedMotion();
  const editing = exercise !== undefined;
  /** Catalog exercises only change how they are logged (reps or time). */
  const catalog = editing && !exercise.isCustom;

  const [name, setName] = useState(exercise?.name ?? initialName ?? '');
  const [primary, setPrimary] = useState<MuscleGroup | undefined>(exercise?.muscleGroup);
  const [secondary, setSecondary] = useState<MuscleGroup[]>(exercise?.secondaryMuscleGroups ?? []);
  const [equipment, setEquipment] = useState<Equipment | undefined>(exercise?.equipment);
  const [notes, setNotes] = useState(exercise?.notes ?? '');
  const [trackingType, setTrackingType] = useState<TrackingType>(exercise?.trackingType ?? 'reps');
  const [usesLoad, setUsesLoad] = useState(exercise?.usesLoad ?? false);
  const [movement, setMovement] = useState<MovementPattern>(
    exercise?.movementPattern ?? 'isolation',
  );
  const [open, setOpen] = useState(false);
  const [nameFocused, setNameFocused] = useState(false);
  const [notesFocused, setNotesFocused] = useState(false);
  const [saving, setSaving] = useState(false);

  const chevron = useSharedValue(0);
  useEffect(() => {
    chevron.value = withTiming(open ? 1 : 0, { duration: reduced ? motion.reduced : motion.base });
  }, [open, reduced, chevron]);
  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${chevron.value * 180}deg` }],
  }));

  const trimmed = name.trim();
  const ready = catalog || (trimmed.length > 0 && primary !== undefined);
  const secondaryShown = secondary.filter((g) => g !== primary);

  function pickPrimary(group: MuscleGroup) {
    haptics.selection();
    setPrimary(group);
    setSecondary((s) => s.filter((g) => g !== group));
  }

  function toggleSecondary(group: MuscleGroup) {
    haptics.selection();
    setSecondary((s) => (s.includes(group) ? s.filter((g) => g !== group) : [...s, group]));
  }

  function pickEquipment(item: Equipment) {
    haptics.selection();
    setEquipment((current) => (current === item ? undefined : item));
  }

  async function save() {
    if (!ready || primary === undefined || saving) return;
    setSaving(true);
    const common = {
      name: trimmed,
      muscleGroup: primary,
      secondaryMuscleGroups: secondaryShown,
      movementPattern: movement,
    };
    const load = trackingType === 'time' && usesLoad;
    const typeChanged = exercise !== undefined && exercise.trackingType !== trackingType;
    const loadChanged =
      exercise !== undefined && trackingType === 'time' && (exercise.usesLoad ?? false) !== load;
    if (exercise && typeChanged) {
      // With history the change converts it (S7 §4): ask first, and on cancel save nothing.
      const count = await attempt(() => services.countCompletedSets(exercise.id));
      if (count === undefined) return setSaving(false);
      if (count > 0 && !(await confirmConversion(exercise.name, count, trackingType))) {
        setSaving(false);
        return;
      }
    }
    const saved = await attempt(async () => {
      if (!exercise) {
        return repos.exercises.create({
          ...common,
          equipment,
          notes: notes.trim() || undefined,
          trackingType,
          usesLoad: load,
        });
      }
      let result = exercise;
      if (!catalog) {
        // In a patch, null clears an optional field.
        result = await repos.exercises.update(exercise.id, {
          ...common,
          equipment: equipment ?? null,
          notes: notes.trim() || null,
        });
      }
      // The fixed note belongs to the user, also on a catalog exercise.
      if (catalog && (notes.trim() || null) !== (exercise.notes?.trim() || null)) {
        result = await repos.exercises.setNotes(exercise.id, notes.trim() || null);
      }
      if (typeChanged || loadChanged) {
        result = await services.changeTrackingType(exercise.id, { trackingType, usesLoad: load });
      }
      return result;
    });
    setSaving(false);
    if (!saved) return;
    haptics.success();
    // Goes back to the existing Elegir ejercicio and hands it the saved id (it pre-selects it).
    router.dismissTo({
      pathname: '/elegir-ejercicio',
      params: {
        ...(dayId ? { dayId } : {}),
        ...(workoutId ? { workoutId } : {}),
        ...(afterOrder !== undefined ? { afterOrder } : {}),
        ...(replaceId ? { replaceId } : {}),
        savedId: saved.id,
        savedKind: editing ? 'edited' : 'created',
        savedAt: String(Date.now()),
      },
    });
  }

  const tracking = (
    <View style={styles.field}>
      <Text variant="label">Cómo se registra</Text>
      <TrackingTypeControl
        trackingType={trackingType}
        usesLoad={usesLoad}
        onChange={(next) => {
          haptics.selection();
          setTrackingType(next.trackingType);
          setUsesLoad(next.usesLoad);
        }}
      />
    </View>
  );

  const summary = [
    equipment ? EQUIPMENT_LABELS[equipment] : null,
    movement !== 'isolation' ? MOVEMENT_LABELS[movement] : null,
    secondaryShown.length > 0 ? `+${secondaryShown.length} grupos` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const hint = ready
    ? 'Con esto ya podés guardar'
    : `Falta ${trimmed.length === 0 ? 'el nombre' : 'el grupo'}`;

  return (
    <ScreenContainer edges={['left', 'right']}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ paddingBottom: hit.cta + insets.bottom + space.xxxl + space.xxl }}
      >
        <Text variant="displayL" accessibilityRole="header" style={styles.title}>
          {catalog ? exercise.name : editing ? 'Editar ejercicio' : 'Crear ejercicio'}
        </Text>

        <Animated.View
          style={styles.form}
          layout={reduced ? undefined : LinearTransition.duration(motion.base)}
        >
          {catalog ? null : (
            <>
              <View style={styles.field}>
                <View style={styles.labelRow}>
                  <Text variant="label">Nombre</Text>
                  <Text variant="label" color="accent">
                    *
                  </Text>
                </View>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  onFocus={() => setNameFocused(true)}
                  onBlur={() => setNameFocused(false)}
                  placeholder="Ej.: Sentadilla con pausa"
                  placeholderTextColor={colors.textDisabled}
                  selectionColor={colors.accent}
                  accessibilityLabel="Nombre del ejercicio"
                  maxLength={EXERCISE_NAME_MAX_LENGTH}
                  autoCapitalize="sentences"
                  returnKeyType="done"
                  style={[
                    styles.nameInput,
                    trimmed.length === 0 && nameFocused ? styles.ringAccent : null,
                    trimmed.length > 0 && nameFocused ? styles.ringFocus : null,
                  ]}
                />
              </View>

              <View style={styles.field}>
                <View style={styles.labelRow}>
                  <Text variant="label">Grupo muscular principal</Text>
                  <Text variant="label" color="accent">
                    *
                  </Text>
                </View>
                <View style={styles.chips} accessibilityRole="radiogroup">
                  {MUSCLE_GROUPS.map((g) => (
                    <Chip
                      key={g}
                      label={MUSCLE_GROUP_LABELS[g]}
                      selected={primary === g}
                      onPress={() => pickPrimary(g)}
                    />
                  ))}
                </View>
              </View>
            </>
          )}
          {tracking}

          {catalog ? null : (
            <View style={styles.ready} accessibilityLiveRegion="polite">
              <Icon
                name="check"
                size={14}
                color={ready ? 'success' : 'textTertiary'}
                strokeWidth={3}
              />
              <Text variant="caption" color={ready ? 'success' : 'textTertiary'}>
                {hint}
              </Text>
            </View>
          )}

          {catalog ? null : (
            <>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel="Más detalles"
                accessibilityState={{ expanded: open }}
                onPress={() => {
                  haptics.light();
                  setOpen((o) => !o);
                }}
                style={styles.moreToggle}
              >
                <View style={styles.moreLabel}>
                  <Text variant="bodyMSemi">Más detalles</Text>
                  <Text variant="bodyM" color="textSecondary">
                    · opcional
                  </Text>
                </View>
                <View style={styles.moreRight}>
                  {!open && summary ? (
                    <Text
                      variant="caption"
                      color="textSecondary"
                      numberOfLines={1}
                      style={styles.summary}
                    >
                      {summary}
                    </Text>
                  ) : null}
                  <Animated.View style={chevronStyle}>
                    <Icon name="chevronDown" size={20} color="textSecondary" strokeWidth={2.4} />
                  </Animated.View>
                </View>
              </PressableScale>

              {open ? (
                <Animated.View
                  entering={FadeIn.duration(reduced ? motion.reduced : motion.base + 20)}
                  style={styles.details}
                >
                  <View style={styles.field}>
                    <Text variant="label">Grupos secundarios</Text>
                    <View style={styles.chips}>
                      {MUSCLE_GROUPS.filter((g) => g !== primary).map((g) => (
                        <Chip
                          key={g}
                          label={MUSCLE_GROUP_LABELS[g]}
                          selected={secondary.includes(g)}
                          onPress={() => toggleSecondary(g)}
                        />
                      ))}
                    </View>
                  </View>

                  <View style={styles.field}>
                    <Text variant="label">Equipamiento</Text>
                    <View style={styles.equipGrid} accessibilityRole="radiogroup">
                      {EQUIPMENT.map((item) => {
                        const on = equipment === item;
                        return (
                          <PressableScale
                            key={item}
                            accessibilityRole="radio"
                            accessibilityState={{ checked: on }}
                            onPress={() => pickEquipment(item)}
                            style={[styles.equip, on && styles.equipOn]}
                          >
                            <Text
                              variant="segmentM"
                              color={on ? 'onAccent' : 'textBody'}
                              style={styles.equipLabel}
                              numberOfLines={2}
                            >
                              {EQUIPMENT_LABELS[item]}
                            </Text>
                          </PressableScale>
                        );
                      })}
                    </View>
                  </View>

                  <View style={styles.field}>
                    <Text variant="label">Tipo de movimiento</Text>
                    <View style={styles.chips} accessibilityRole="radiogroup">
                      {MOVEMENT_PATTERNS.map((p) => (
                        <Chip
                          key={p}
                          label={MOVEMENT_LABELS[p]}
                          selected={movement === p}
                          onPress={() => {
                            haptics.selection();
                            setMovement(p);
                          }}
                        />
                      ))}
                    </View>
                    <Text variant="caption" color="textTertiary">
                      Decide qué accesorios aparecen de entrada en este ejercicio.
                    </Text>
                  </View>

                  <View style={styles.field}>
                    <Text variant="label">Nota fija</Text>
                    <Pressable
                      accessible={false}
                      style={[styles.notesBox, notesFocused && styles.ringFocus]}
                    >
                      <TextInput
                        value={notes}
                        onChangeText={setNotes}
                        onFocus={() => setNotesFocused(true)}
                        onBlur={() => setNotesFocused(false)}
                        placeholder="Ej.: pausa de 2 s abajo, rodillas afuera"
                        placeholderTextColor={colors.textDisabled}
                        selectionColor={colors.accent}
                        accessibilityLabel="Nota fija"
                        multiline
                        textAlignVertical="top"
                        style={styles.notesInput}
                      />
                    </Pressable>
                    <Text variant="caption" color="textTertiary">
                      Se ve en Entrenando cada vez que hagas este ejercicio.
                    </Text>
                  </View>
                </Animated.View>
              ) : null}
            </>
          )}
        </Animated.View>
      </ScrollView>

      <View
        style={[
          styles.footer,
          keyboard > 0
            ? { bottom: keyboard, paddingBottom: space.sm }
            : { paddingBottom: Math.max(insets.bottom, space.lg) },
        ]}
        pointerEvents="box-none"
      >
        <LinearGradient
          colors={[colors.backgroundClear, colors.background]}
          locations={[0, 0.3]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        <Button
          title={editing ? 'Guardar cambios' : 'Guardar ejercicio'}
          size="lg"
          disabled={!ready}
          loading={saving}
          onPress={save}
        />
        {editing ? null : (
          <Text variant="caption" color="textTertiary" style={styles.footnote}>
            Solo hacen falta nombre y grupo principal
          </Text>
        )}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  /** First thing under the native header (design/L5 option A): 8 pt. */
  title: { marginTop: space.sm },
  form: { paddingTop: space.lg, gap: space.xl - 2 },
  field: { gap: space.sm },
  labelRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.xs },
  nameInput: {
    ...inputType.bodyInput,
    height: hit.row,
    paddingHorizontal: space.lg - 2,
    borderRadius: radii.lg - 2,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
    color: colors.textPrimary,
  },
  ringAccent: { borderColor: colors.accent, borderWidth: stroke.thick },
  ringFocus: { borderColor: colors.accent },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm - 2 },
  ready: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 2, marginTop: -space.xs },
  moreToggle: {
    height: hit.row,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: space.lg - 2,
    paddingRight: space.md,
    borderRadius: radii.lg - 2,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
  },
  moreLabel: { flexDirection: 'row', alignItems: 'baseline', gap: space.xs + 2 },
  moreRight: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  summary: { flexShrink: 1 },
  details: { gap: space.xl - 2 },
  equipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm - 2 },
  equip: {
    flexBasis: '23%',
    flexGrow: 1,
    minHeight: hit.min + space.xs,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.xs,
    borderRadius: radii.lg - 2,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
  },
  equipOn: { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary },
  equipLabel: { textAlign: 'center' },
  notesBox: {
    paddingHorizontal: space.lg - 2,
    paddingVertical: space.md,
    borderRadius: radii.lg - 2,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
  },
  notesInput: {
    ...inputType.bodyInput,
    height: inputHeight.body * 3 + space.xs,
    padding: 0,
    color: colors.textPrimary,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingTop: space.xl,
  },
  footnote: { textAlign: 'center' },
});
