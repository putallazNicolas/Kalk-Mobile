import { groupLabels, MAX_GROUP_SIZE, MIN_GROUP_SIZE, type PlannedExercise } from '@gym/core';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { LinearTransition, useReducedMotion } from 'react-native-reanimated';

import {
  Button,
  DashedAddButton,
  EditableTitle,
  EmptyState,
  ErrorState,
  LoadingState,
  PlannedExerciseRow,
  PlannedGroupBox,
  SavedIndicator,
  ScreenContainer,
  Text,
  confirm,
  showUndoToast,
} from '../../../components';
import { useRepositories } from '../../../data/DataProvider';
import { useFocusAsync } from '../../../data/useFocusAsync';
import { adjustStore, useAdjustSession } from '../../../lib/coach/adjustStore';
import { exercisesById, planSignature } from '../../../lib/coach/adjust';
import { planLine } from '../../../lib/coach/planLine';
import { attempt } from '../../../lib/errors';
import { moveId } from '../../../lib/reorder';
import { ungroupWithUndo } from '../../../lib/ungroup';
import { colors, motion, radii, space, stroke } from '../../../theme';

export default function DayScreen() {
  const { dayId, isNew } = useLocalSearchParams<{ dayId: string; isNew?: string }>();
  const repos = useRepositories();
  const router = useRouter();
  const reduced = useReducedMotion();
  const { data, loading, error, reload } = useFocusAsync(async () => {
    const day = await repos.routines.getDay(dayId);
    if (!day) return null;
    const [exercises, routine, settings] = await Promise.all([
      repos.exercises.getByIds(day.exercises.map((e) => e.exerciseId)),
      repos.routines.getById(day.routineId),
      repos.settings.get(),
    ]);
    return {
      day,
      unit: settings.unit,
      names: new Map(exercises.map((e) => [e.id, e.name])),
      position: routine ? routine.days.findIndex((d) => d.id === day.id) + 1 : 0,
    };
  }, [dayId]);
  const adjust = useAdjustSession();
  const [saved, setSaved] = useState(0);
  // Leaving the screen (back or «Listo») goes back to the coach's own data.
  useEffect(
    () => () => {
      adjustStore.end();
    },
    [],
  );
  /** Group select mode: new group, or adding to an existing one. */
  const [selecting, setSelecting] = useState<{ addTo?: string } | null>(null);
  const [picked, setPicked] = useState<string[]>([]);

  if (loading && data === undefined)
    return (
      <Shell>
        <LoadingState />
      </Shell>
    );
  if (error && data === undefined)
    return (
      <Shell>
        <ErrorState message="No pudimos cargar el día." onRetry={reload} />
      </Shell>
    );
  if (!data)
    return (
      <Shell>
        <EmptyState title="Día no encontrado" message="Quizás ya lo eliminaste." />
      </Shell>
    );

  const { day, names, position, unit } = data;
  const baseExercises = adjust ? exercisesById(adjust.base) : null;
  // The tabs are the days of the week this day belongs to.
  const baseDays = adjust
    ? (adjust.base.weeks.find((w) => w.days.some((d) => d.id === day.id))?.days ?? [])
    : [];
  const firstName = adjust ? adjust.displayName.trim().split(/\s+/)[0] : '';
  const ids = day.exercises.map((e) => e.id);
  const totalSets = day.exercises.reduce((sum, e) => sum + e.plannedSets.length, 0);
  const labels = groupLabels(day.exercises, day.groups);
  const byId = new Map(day.exercises.map((e) => [e.id, e]));
  /** Ungrouped exercises and whole groups, in day order: what the block arrows move. */
  const units: Unit[] = [];
  for (const e of day.exercises) {
    const info = e.groupId ? labels.find((l) => l.groupId === e.groupId) : undefined;
    if (!info) units.push({ ids: [e.id] });
    else if (info.memberIds[0] === e.id) units.push({ ids: info.memberIds, groupId: info.groupId });
  }
  const ungrouped = day.exercises.filter((e) => !labels.some((l) => l.memberIds.includes(e.id)));
  const addGroup = selecting?.addTo ? labels.find((l) => l.groupId === selecting.addTo) : undefined;
  const cap = addGroup ? MAX_GROUP_SIZE - addGroup.memberIds.length : MAX_GROUP_SIZE;
  const minPicked = addGroup ? 1 : MIN_GROUP_SIZE;

  async function persist(run: () => Promise<unknown>) {
    const ok = await attempt(async () => {
      await run();
      return true;
    });
    if (ok) setSaved((n) => n + 1);
    reload();
    return ok;
  }

  /** The title already validated and trimmed the name. */
  async function saveName(name: string) {
    return (await persist(() => repos.routines.updateDay(day.id, { name }))) === true;
  }

  async function moveUnit(index: number, delta: -1 | 1) {
    const order = moveId(
      units.map((_, i) => String(i)),
      index,
      delta,
    );
    await persist(() =>
      repos.routines.reorderPlannedExercises(
        day.id,
        order.flatMap((i) => units[Number(i)]?.ids ?? []),
      ),
    );
  }

  async function moveInGroup(unit: Unit, index: number, delta: -1 | 1) {
    const inner = moveId(unit.ids, index, delta);
    const start = ids.indexOf(unit.ids[0] ?? '');
    await persist(() =>
      repos.routines.reorderPlannedExercises(day.id, [
        ...ids.slice(0, start),
        ...inner,
        ...ids.slice(start + unit.ids.length),
      ]),
    );
  }

  function stopSelecting() {
    setSelecting(null);
    setPicked([]);
  }

  async function confirmSelection() {
    const addTo = selecting?.addTo;
    const made: { id?: string } = {};
    const ok = await persist(async () => {
      if (addTo) return repos.routines.addToPlannedGroup(addTo, picked);
      const group = await repos.routines.createPlannedGroup(day.id, picked);
      made.id = group.id;
      return group;
    });
    if (ok) stopSelecting();
    if (ok && made.id) await announceGroup(made.id);
  }

  /** "Superserie A armada · Deshacer" (design/SS1 board 3). */
  async function announceGroup(groupId: string) {
    const fresh = await attempt(() => repos.routines.getDay(day.id));
    const info = fresh
      ? groupLabels(fresh.exercises, fresh.groups).find((l) => l.groupId === groupId)
      : undefined;
    if (!info) return;
    const circuit = info.kind === 'circuit';
    showUndoToast({
      message: `${circuit ? 'Circuito' : 'Superserie'} ${info.letter} ${circuit ? 'armado' : 'armada'}`,
      tone: 'success',
      onUndo: () => {
        void attempt(() => repos.routines.deletePlannedGroup(groupId)).then(() => {
          setSaved((n) => n + 1);
          reload();
        });
      },
    });
  }

  function toggle(id: string) {
    setPicked((current) =>
      current.includes(id) ? current.filter((x) => x !== id) : [...current, id],
    );
  }

  function open(p: PlannedExercise) {
    Keyboard.dismiss();
    router.push({
      pathname: '/rutina/ejercicio/[plannedId]',
      params: { plannedId: p.id, dayId: day.id },
    });
  }

  /** The row of «Ajustar para»: the line with the coach's load, and the program's plan when it differs. */
  function adjustOf(p: PlannedExercise, base: ReturnType<typeof exercisesById>) {
    const was = base.get(p.id);
    const differs =
      !was ||
      planSignature(was) !==
        planSignature({
          id: p.id,
          exerciseId: p.exerciseId,
          repsMode: p.repsMode,
          plannedSets: p.plannedSets,
          ...(p.restSeconds === undefined ? {} : { restSeconds: p.restSeconds }),
          ...(p.groupId ? { groupId: p.groupId } : {}),
        });
    return {
      line: planLine(p, unit),
      differs,
      ...(differs && was ? { plan: planLine(was, unit) } : {}),
    };
  }

  function finishAdjusting() {
    router.back();
  }

  async function backToProgram() {
    if (!adjust) return;
    const ok = await confirm({
      title: '¿Volver al programa?',
      message: `Se deshacen los ajustes de ${firstName}.`,
      confirmLabel: 'Volver al programa',
      destructive: true,
    });
    if (!ok) return;
    adjustStore.discard(adjust.userId);
    router.back();
  }

  function rowOf(p: PlannedExercise, i: number, extra: Partial<RowExtra>) {
    return (
      <PlannedExerciseRow
        planned={p}
        name={names.get(p.exerciseId) ?? 'Ejercicio'}
        position={i + 1}
        canMoveUp={extra.canMoveUp ?? false}
        canMoveDown={extra.canMoveDown ?? false}
        onOpen={() => open(p)}
        onMove={extra.onMove ?? (() => undefined)}
        groupLabel={extra.groupLabel}
        adjust={baseExercises ? adjustOf(p, baseExercises) : undefined}
        select={
          selecting && !extra.groupLabel
            ? {
                selected: picked.includes(p.id),
                disabled: picked.length >= cap,
                onToggle: () => toggle(p.id),
              }
            : undefined
        }
      />
    );
  }

  const canGroup = !selecting && ungrouped.length >= MIN_GROUP_SIZE;

  return (
    <Shell>
      {/*
        Native header (design/L5 option A): only the chevron; "Agrupar" and the save status go on
        the right. With nothing to show, no headerRight at all: on iOS 26 any header item gets a
        glass bubble, so an empty View drew an empty circular button.
      */}
      <Stack.Screen
        options={{
          headerRight: adjust
            ? () => (
                <Button
                  title="Listo"
                  variant="secondary"
                  size="sm"
                  onPress={finishAdjusting}
                  style={styles.listo}
                />
              )
            : !(canGroup || saved > 0)
              ? undefined
              : () => (
                  <View style={styles.headerRight}>
                    {canGroup ? (
                      <Button
                        title="Agrupar"
                        variant="ghost"
                        size="sm"
                        icon="link"
                        onPress={() => setSelecting({})}
                      />
                    ) : null}
                    <SavedIndicator stamp={saved} />
                  </View>
                ),
        }}
      />
      <ScrollView
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        showsVerticalScrollIndicator={false}
      >
        {adjust ? (
          <View style={styles.adjustHead}>
            <Text variant="label" color="textSecondary" numberOfLines={1}>
              {`Ajustar para ${adjust.displayName}`}
            </Text>
            <Text variant="displayL" numberOfLines={2}>
              {day.name}
            </Text>
            <DayTabs
              days={baseDays.map((d) => ({ id: d.id, name: d.name }))}
              current={day.id}
              onPick={(id) => router.setParams({ dayId: id })}
            />
          </View>
        ) : (
          <EditableTitle
            label={position > 0 ? `Día ${position} · nombre` : 'Nombre del día'}
            value={day.name}
            onCommit={saveName}
            placeholder="Nombre del día"
            emptyHelper="Ej.: Piernas A, Torso B, Empuje"
            autoFocus={isNew === '1'}
          />
        )}

        <View style={styles.sectionHead}>
          <View style={styles.inlineRow}>
            <Text variant="label">Ejercicios</Text>
            <Text variant="numS" color="textPrimary">
              {day.exercises.length}
            </Text>
          </View>
          <View style={[styles.inlineRow, styles.sectionCaption]}>
            <Text variant="numS" color="textBody">
              {totalSets}
            </Text>
            <Text
              variant="caption"
              color="textTertiary"
              numberOfLines={1}
              style={styles.sectionCaption}
            >
              {`${totalSets === 1 ? 'serie' : 'series'} · tocá uno para editarlo`}
            </Text>
          </View>
        </View>

        <View style={styles.list}>
          {day.exercises.length === 0 ? (
            <Text variant="bodyS" color="textSecondary">
              Todavía no hay ejercicios. Agregá el primero.
            </Text>
          ) : null}
          {units.map((unit, u) => {
            const info = unit.groupId ? labels.find((l) => l.groupId === unit.groupId) : undefined;
            const group = info ? day.groups.find((g) => g.id === info.groupId) : undefined;
            const first = byId.get(unit.ids[0] ?? '');
            return (
              <Animated.View
                key={unit.ids[0]}
                layout={reduced ? undefined : LinearTransition.duration(motion.base + 20)}
              >
                {info && group ? (
                  <View pointerEvents={selecting ? 'none' : 'auto'} style={selecting && styles.dim}>
                    <PlannedGroupBox
                      title={`${info.kind === 'circuit' ? 'Circuito' : 'Superserie'} ${info.letter}`}
                      restBetweenExercises={group.restBetweenExercisesSeconds}
                      restBetweenRounds={group.restBetweenRoundsSeconds}
                      canMoveUp={u > 0}
                      canMoveDown={u < units.length - 1}
                      onMove={(delta) => moveUnit(u, delta)}
                      onOpenRests={() =>
                        router.push({
                          pathname: '/rutina/grupo/[groupId]',
                          params: { groupId: group.id, dayId: day.id },
                        })
                      }
                      onAddMembers={
                        info.memberIds.length < MAX_GROUP_SIZE && ungrouped.length > 0
                          ? () => {
                              setPicked([]);
                              setSelecting({ addTo: group.id });
                            }
                          : undefined
                      }
                      onUngroup={() => {
                        void ungroupWithUndo(repos, group.id, info.memberIds, () => {
                          setSaved((n) => n + 1);
                          reload();
                        });
                      }}
                    >
                      {unit.ids.map((id, m) => {
                        const p = byId.get(id);
                        if (!p) return null;
                        return (
                          <View key={id}>
                            {rowOf(p, ids.indexOf(id), {
                              groupLabel: info.memberLabels[id],
                              canMoveUp: m > 0,
                              canMoveDown: m < unit.ids.length - 1,
                              onMove: (delta) => moveInGroup(unit, m, delta),
                            })}
                          </View>
                        );
                      })}
                    </PlannedGroupBox>
                  </View>
                ) : first ? (
                  rowOf(first, ids.indexOf(first.id), {
                    canMoveUp: u > 0,
                    canMoveDown: u < units.length - 1,
                    onMove: (delta) => moveUnit(u, delta),
                  })
                ) : null}
              </Animated.View>
            );
          })}
        </View>

        {selecting ? null : (
          <DashedAddButton
            title="Agregar ejercicio"
            onPress={() => {
              Keyboard.dismiss();
              router.push({ pathname: '/elegir-ejercicio', params: { dayId: day.id } });
            }}
          />
        )}
        {day.exercises.length > 0 && !selecting ? (
          <Text variant="caption" color="textTertiary" style={styles.footHint}>
            {adjust
              ? `Lo que difiere del programa lleva un punto. «Volver al programa» deshace los ajustes de ${firstName}.`
              : 'Para quitar un ejercicio, abrilo y tocá «Quitar del día».'}
          </Text>
        ) : null}
        {adjust && !selecting ? (
          <Button title="Volver al programa" variant="ghost" onPress={() => void backToProgram()} />
        ) : null}
      </ScrollView>
      {selecting ? (
        <View style={styles.bar}>
          {picked.length >= cap ? (
            <Text variant="caption" color="textTertiary" style={styles.barHint}>
              {`Máximo ${MAX_GROUP_SIZE} ejercicios por grupo`}
            </Text>
          ) : null}
          <View style={styles.barRow}>
            <Button
              title="Cancelar"
              variant="ghost"
              onPress={stopSelecting}
              style={styles.cancel}
            />
            <Button
              title={addGroup ? `Agregar (${picked.length})` : `Agrupar (${picked.length})`}
              disabled={picked.length < minPicked}
              onPress={confirmSelection}
              style={styles.confirm}
            />
          </View>
        </View>
      ) : null}
    </Shell>
  );
}

/** The days of the program as a segmented control (design/P6 board 4): one tap switches day. */
function DayTabs({
  days,
  current,
  onPick,
}: {
  days: { id: string; name: string }[];
  current: string;
  onPick: (id: string) => void;
}) {
  const scrolls = days.length > 4;
  const items = days.map((d) => {
    const on = d.id === current;
    return (
      <Pressable
        key={d.id}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        onPress={() => onPick(d.id)}
        style={[styles.tab, scrolls ? styles.tabFixed : styles.tabFlex, on && styles.tabOn]}
      >
        <Text variant="buttonS" color={on ? 'onAccent' : 'textSecondary'} numberOfLines={1}>
          {d.name}
        </Text>
      </Pressable>
    );
  });
  return (
    <View style={styles.tabs}>
      {scrolls ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsRow}
        >
          {items}
        </ScrollView>
      ) : (
        <View style={styles.tabsRow}>{items}</View>
      )}
    </View>
  );
}

interface Unit {
  ids: string[];
  groupId?: string;
}

interface RowExtra {
  groupLabel: string;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMove: (delta: -1 | 1) => void;
}

/**
 * Under the native stack header: no top safe area (the header already has it), but the bottom one,
 * so the last row and the Agrupar bar clear the home indicator.
 */
function Shell({ children }: { children: React.ReactNode }) {
  return <ScreenContainer edges={['left', 'right', 'bottom']}>{children}</ScreenContainer>;
}

const styles = StyleSheet.create({
  /** The title is the first thing, 8 pt below the bar (S5 box "22:30", navigation point 3). */
  content: { gap: space.lg + 2, paddingTop: space.sm, paddingBottom: space.xxxl },
  inlineRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.xs + 1, minWidth: 0 },
  sectionCaption: { flexShrink: 1 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: -space.sm,
  },
  listo: { alignSelf: 'center' },
  adjustHead: { gap: space.sm + 2 },
  tabs: {
    padding: 4,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
  },
  tabsRow: { flexDirection: 'row', gap: 4 },
  tab: {
    height: 34,
    borderRadius: radii.sm,
    paddingHorizontal: space.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabFlex: { flex: 1, minWidth: 0 },
  tabFixed: { minWidth: 92 },
  tabOn: { backgroundColor: colors.textPrimary },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dim: { opacity: 0.45 },
  bar: {
    gap: space.sm,
    paddingTop: space.md,
    borderTopWidth: stroke.hairline,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
  barHint: { textAlign: 'center' },
  barRow: { flexDirection: 'row', gap: space.sm },
  cancel: { flex: 1 },
  confirm: { flex: 2 },
  list: { gap: space.sm + 2 },
  footHint: { textAlign: 'center', paddingHorizontal: space.xs },
});
