import { duplicateAsMine } from '@gym/core';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { LinearTransition, useReducedMotion } from 'react-native-reanimated';

import {
  ActionSheet,
  DashedAddButton,
  EditableTitle,
  EmptyState,
  ErrorState,
  IconButton,
  LoadingState,
  SavedIndicator,
  ScreenContainer,
  Switch,
  Text,
  confirm,
} from '../../components';
import { CoachBadge } from '../../components/coach/CoachBadge';
import { useRepositories } from '../../data/DataProvider';
import { useFocusAsync } from '../../data/useFocusAsync';
import { attempt } from '../../lib/errors';
import { firstNameOf } from '../../lib/coach/names';
import { moveId } from '../../lib/reorder';
import { dayMeta } from '../../lib/routineFormat';
import { colors, hit, motion, radii, space, stroke } from '../../theme';

export default function RoutineScreen() {
  const { routineId } = useLocalSearchParams<{ routineId: string }>();
  const repos = useRepositories();
  const router = useRouter();
  const reduced = useReducedMotion();
  const { data, loading, error, reload } = useFocusAsync(
    () => repos.routines.getById(routineId),
    [routineId],
  );
  const [saved, setSaved] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);

  if (loading && data === undefined)
    return (
      <Shell>
        <LoadingState />
      </Shell>
    );
  if (error && data === undefined)
    return (
      <Shell>
        <ErrorState message="No pudimos cargar la rutina." onRetry={reload} />
      </Shell>
    );
  if (!data)
    return (
      <Shell>
        <EmptyState title="Rutina no encontrada" message="Quizás ya la eliminaste." />
      </Shell>
    );

  const routine = data;
  const dayIds = routine.days.map((d) => d.id);
  /** A program the profe assigned: it trains, activates and archives, but is not edited (V3). */
  const locked = routine.readOnly === true;
  const coachName = routine.authorName ?? 'tu profe';
  const coachFirst = firstNameOf(coachName);

  /** Runs a mutation; on success marks "Guardado" and reloads (the reload is not awaited: the title keeps its draft until the new name arrives). */
  async function persist(run: () => Promise<unknown>) {
    const result = await attempt(async () => {
      await run();
      return true;
    });
    if (result) setSaved((n) => n + 1);
    reload();
    return result;
  }

  /** The title already validated and trimmed the name; resolves after the reload. */
  async function saveName(name: string) {
    return (await persist(() => repos.routines.update(routine.id, { name }))) === true;
  }

  async function move(index: number, delta: -1 | 1) {
    await persist(() => repos.routines.reorderDays(routine.id, moveId(dayIds, index, delta)));
  }

  async function removeDay(id: string, name: string) {
    const ok = await confirm({
      title: `¿Eliminar ${name}?`,
      message:
        'Se borran sus ejercicios planificados. Los entrenamientos que ya registraste se conservan.',
      confirmLabel: 'Eliminar',
      destructive: true,
    });
    if (!ok) return;
    await persist(() => repos.routines.deleteDay(id));
  }

  async function addDay() {
    Keyboard.dismiss();
    const day = await attempt(() =>
      repos.routines.addDay(routine.id, { name: `Día ${routine.days.length + 1}` }),
    );
    if (day) {
      setSaved((n) => n + 1);
      router.push({ pathname: '/rutina/dia/[dayId]', params: { dayId: day.id, isNew: '1' } });
    }
  }

  async function toggleActive(value: boolean) {
    await persist(() => repos.routines.setActive(value ? routine.id : null));
  }

  return (
    <Shell>
      {/* Native header (design/L5 option A): only the chevron; the save status goes on the right. */}
      {/* No headerRight until something was saved: an empty item is an empty glass bubble on iOS 26. */}
      <Stack.Screen
        options={{
          headerRight: locked
            ? () => (
                <IconButton
                  glyph="⋯"
                  label="Opciones del programa"
                  bare
                  onPress={() => setMenuOpen(true)}
                />
              )
            : saved > 0
              ? () => <SavedIndicator stamp={saved} />
              : undefined,
        }}
      />
      <ScrollView
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        showsVerticalScrollIndicator={false}
      >
        {locked ? (
          <View style={styles.lockedHead}>
            <CoachBadge name={coachName} />
            <Text variant="displayM" numberOfLines={2}>
              {routine.name}
            </Text>
            <Text variant="bodyS" color="textSecondary">
              {`Este programa lo arma ${coachFirst} y no se edita. Mientras entrenás podés cambiar pesos, reps, series y sumar ejercicios: queda en tu entreno y ${coachFirst} lo ve.`}
            </Text>
          </View>
        ) : (
          <EditableTitle
            label="Nombre de la rutina"
            value={routine.name}
            onCommit={saveName}
            placeholder="Nombre de la rutina"
          />
        )}

        <View style={styles.activeCard}>
          <View style={styles.activeTexts}>
            <Text variant="bodyStrong">Rutina activa</Text>
            <Text variant="caption">La usamos para sugerirte el día en Hoy</Text>
          </View>
          <Switch
            accessibilityLabel="Rutina activa"
            value={routine.isActive}
            onValueChange={toggleActive}
          />
        </View>

        <View style={styles.sectionHead}>
          <View style={styles.inlineRow}>
            <Text variant="label">Días</Text>
            <Text variant="numS" color="textPrimary">
              {routine.days.length}
            </Text>
          </View>
          <Text variant="caption" color="textTertiary">
            Se entrenan en este orden
          </Text>
        </View>

        <View style={styles.days}>
          {routine.days.length === 0 ? (
            <Text variant="bodyS" color="textSecondary">
              Todavía no hay días. Agregá el primero.
            </Text>
          ) : null}
          {routine.days.map((day, i) => {
            const sets = day.exercises.reduce((sum, e) => sum + e.plannedSets.length, 0);
            return (
              <Animated.View
                key={day.id}
                layout={reduced ? undefined : LinearTransition.duration(motion.base + 20)}
                style={styles.dayRow}
              >
                <View style={styles.dayNumber}>
                  <Text variant="displayM" color="accent">
                    {i + 1}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${day.name}, ${dayMeta(day.exercises.length, sets)}`}
                  onPress={() => {
                    Keyboard.dismiss();
                    router.push({ pathname: '/rutina/dia/[dayId]', params: { dayId: day.id } });
                  }}
                  style={styles.dayInfo}
                >
                  <Text variant="displayS" numberOfLines={1}>
                    {day.name}
                  </Text>
                  <Text variant="caption" numberOfLines={1}>
                    {dayMeta(day.exercises.length, sets)}
                  </Text>
                </Pressable>
                {locked ? null : (
                  <>
                    <IconButton
                      glyph="↑"
                      label={`Subir ${day.name}`}
                      bare
                      narrow
                      tint="textBody"
                      disabled={i === 0}
                      onPress={() => move(i, -1)}
                    />
                    <IconButton
                      glyph="↓"
                      label={`Bajar ${day.name}`}
                      bare
                      narrow
                      tint="textBody"
                      disabled={i === routine.days.length - 1}
                      onPress={() => move(i, 1)}
                    />
                    <IconButton
                      glyph="trash"
                      label={`Eliminar ${day.name}`}
                      bare
                      tint="textSecondary"
                      onPress={() => removeDay(day.id, day.name)}
                    />
                  </>
                )}
              </Animated.View>
            );
          })}
        </View>

        {locked ? null : <DashedAddButton title="Agregar día" onPress={addDay} />}
      </ScrollView>
      {locked ? (
        <ActionSheet
          visible={menuOpen}
          label={`${routine.name} · De ${coachFirst}`}
          onClose={() => setMenuOpen(false)}
          items={[
            {
              label: 'Editar programa',
              icon: 'pencil',
              disabled: true,
              detail: `Solo ${coachFirst}`,
              onPress: () => {},
            },
            {
              label: 'Duplicar como rutina mía',
              icon: 'copy',
              onPress: async () => {
                const copy = await attempt(() => duplicateAsMine(repos, routine.id));
                if (copy)
                  router.replace({
                    pathname: '/rutina/[routineId]',
                    params: { routineId: copy.id },
                  });
              },
            },
            routine.isActive
              ? { label: 'Activa', icon: 'radio', disabled: true, onPress: () => {} }
              : { label: 'Usar esta en Hoy', icon: 'radio', onPress: () => toggleActive(true) },
          ]}
        />
      ) : null}
    </Shell>
  );
}

/** Under the native stack header: no top safe area (the header already has it), but the bottom one. */
function Shell({ children }: { children: React.ReactNode }) {
  return <ScreenContainer edges={['left', 'right', 'bottom']}>{children}</ScreenContainer>;
}

const styles = StyleSheet.create({
  /** The title is the first thing, 8 pt below the bar (S5 box "22:30", navigation point 3). */
  content: { gap: space.lg + 2, paddingTop: space.sm, paddingBottom: space.xxxl },
  lockedHead: { gap: space.sm },
  activeCard: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingLeft: space.lg,
    paddingRight: space.sm,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
  },
  activeTexts: { flex: 1, gap: 2 },
  inlineRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: -space.sm,
  },
  days: { gap: space.sm - 2 },
  dayRow: {
    height: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingRight: space.xs,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
  },
  dayNumber: {
    width: 48,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    borderRightWidth: stroke.hairline,
    borderRightColor: colors.border,
  },
  dayInfo: {
    flex: 1,
    minWidth: 0,
    minHeight: hit.min,
    justifyContent: 'center',
    gap: 2,
    paddingLeft: space.sm + 2,
  },
});
