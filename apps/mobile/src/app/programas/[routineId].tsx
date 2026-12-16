import type { Exercise, ID, RoutineDayDetail } from '@gym/core';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import { useRepositories } from '../../data/DataProvider';
import { BuilderDay, type DayMenuAction, type DayOps } from '../../components/panel/BuilderDay';
import type { CellKey, FocusHandle } from '../../components/panel/BuilderCell';
import { BuilderShortcuts } from '../../components/panel/BuilderShortcuts';
import { BuilderSidePanel, SIDE_PANEL_WIDTH } from '../../components/panel/BuilderSidePanel';
import { BuilderToast } from '../../components/panel/BuilderToast';
import { AssignDialog } from '../../components/panel/AssignDialog';
import { ExercisePickerDialog } from '../../components/panel/ExercisePickerDialog';
import { Icon } from '../../components/icons';
import { LoadingState } from '../../components/LoadingState';
import { Text } from '../../components/Text';
import { cellKey, moveCell, type Cell } from '../../lib/panel/cells';
import { keyAction, type KeyAction } from '../../lib/panel/keys';
import { notifyCountersChanged } from '../../lib/panel/countersBus';
import { PANEL_WIDE_WIDTH, usePanelMode } from '../../lib/panel/mode';
import { useBuilder } from '../../lib/panel/useBuilder';
import { useDocKeys } from '../../lib/panel/useDocKeys';
import { colors, inputType, radii, space } from '../../theme';

/** Panel · the builder (design/W4): the days of one fixed routine as columns, edited with the keyboard. */
export default function ProgramaRoute() {
  const { routineId, nueva } = useLocalSearchParams<{ routineId: string; nueva?: string }>();
  if (usePanelMode() !== 'panel') return <Redirect href="/rutinas" />;
  return <Builder routineId={routineId} isNew={nueva === '1'} />;
}

const GAP = 12;
const MIN_COLUMN = 260;
const ADD_DAY_WIDTH = 150;

function Builder({ routineId, isNew }: { routineId: ID; isNew: boolean }) {
  const router = useRouter();
  const repos = useRepositories();
  const { width: windowWidth } = useWindowDimensions();
  const b = useBuilder(routineId);
  const { routine, builder } = b;
  const wide = windowWidth >= PANEL_WIDE_WIDTH;

  const [active, setActive] = useState<Cell | null>(null);
  const [activeDayId, setActiveDayId] = useState<ID | null>(null);
  const [selected, setSelected] = useState<{ dayId: ID; plannedId: ID } | null>(null);
  const [menuDayId, setMenuDayId] = useState<ID | null>(null);
  const [renamingDayId, setRenamingDayId] = useState<ID | null>(null);
  const [pickerDayId, setPickerDayId] = useState<ID | null>(null);
  const [cellError, setCellError] = useState<{ key: string; text: string } | null>(null);
  const [areaWidth, setAreaWidth] = useState(0);
  const [areaHeight, setAreaHeight] = useState(0);
  const [pendingFocus, setPendingFocus] = useState<ID | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const [assigning, setAssigning] = useState(false);
  const [editingTitle, setEditingTitle] = useState(isNew);

  const cellRefs = useRef(new Map<string, FocusHandle>());
  const addRefs = useRef(new Map<ID, FocusHandle>());
  const addDayRef = useRef<FocusHandle | null>(null);

  const days = routine?.days ?? [];
  const nameOf = useCallback((id: ID) => b.exercises.get(id)?.name ?? '…', [b.exercises]);

  // A new exercise takes the cursor in its first cell as soon as it is drawn.
  useEffect(() => {
    if (!pendingFocus) return;
    const el = cellRefs.current.get(`${pendingFocus}:sets`);
    if (el) {
      el.focus();
      setPendingFocus(null);
    }
  }, [pendingFocus, routine]);

  const focusCell = (cell: Cell | null | undefined) => {
    if (cell) cellRefs.current.get(cellKey(cell))?.focus();
  };

  async function doAction(action: KeyAction, from: Cell | null) {
    const here = from ?? active;
    const dayId = here?.dayId ?? activeDayId ?? selected?.dayId ?? null;
    switch (action) {
      case 'next':
      case 'prev':
      case 'down':
      case 'up': {
        if (!here) return;
        const target = moveCell(days, here, action);
        if (action === 'next' && (!target || target.dayId !== here.dayId)) {
          // Past the last cell of a day: «+ Ejercicio», so the keyboard can keep building.
          addRefs.current.get(here.dayId)?.focus();
          return;
        }
        focusCell(target);
        return;
      }
      case 'copy':
        if (here) await b.copy(here.dayId, [here.plannedId]);
        else if (dayId) await b.copy(dayId);
        return;
      case 'paste':
        if (b.clip && dayId) await b.run(() => builder.paste(b.clip!, dayId));
        return;
      case 'duplicate':
        if (dayId) await b.run(() => builder.duplicateDay(dayId));
        return;
      case 'undo':
        await b.undo();
        return;
      case 'newExercise':
        if (dayId) setPickerDayId(dayId);
        return;
      case 'rename':
        if (dayId) setRenamingDayId(dayId);
        return;
      case 'delete':
        if (selected) await removeExercise(selected.dayId, selected.plannedId);
        return;
      case 'cancel':
        setMenuDayId(null);
        setSelected(null);
        return;
    }
  }

  async function removeExercise(dayId: ID, plannedId: ID) {
    setSelected(null);
    setActive(null);
    await b.run(() => builder.deleteExercise(plannedId, dayId));
  }

  useDocKeys((action) => void doAction(action, null));

  const onCellKey = async (cell: Cell, e: CellKey) => {
    const action = keyAction(e, true);
    if (!action) return;
    if (action !== 'next' && action !== 'prev' && action !== 'down' && action !== 'up') {
      e.preventDefault();
    }
    await doAction(action, cell);
  };

  const onCommit = async (cell: Cell, text: string) => {
    const error = await b.editCell(cell, text);
    setCellError(error ? { key: cellKey(cell), text: error } : null);
    return error;
  };

  async function pick(exercise: Exercise) {
    const dayId = pickerDayId;
    setPickerDayId(null);
    if (!dayId) return;
    const res = await b.run(() => builder.addExercise(dayId, exercise.id));
    if (res) {
      setPendingFocus(res.plannedId);
    }
  }

  async function menu(dayId: ID, action: DayMenuAction) {
    setMenuDayId(null);
    switch (action) {
      case 'copy':
        await b.copy(dayId);
        return;
      case 'paste':
        if (b.clip) await b.run(() => builder.paste(b.clip!, dayId));
        return;
      case 'duplicate':
        await b.run(() => builder.duplicateDay(dayId));
        return;
      case 'left':
        await b.run(() => builder.moveDay(dayId, -1));
        return;
      case 'rename':
        setRenamingDayId(dayId);
        return;
      case 'delete':
        setSelected(null);
        await b.run(() => builder.deleteDay(dayId));
        return;
    }
  }

  async function addDay() {
    if (!routine) return;
    const res = await b.run(() => builder.addDay(routine.id));
    if (res) {
      setActiveDayId(res.dayId);
      setRenamingDayId(res.dayId);
    }
  }

  async function duplicateRoutine() {
    if (!routine) return;
    const res = await b.run(() => builder.duplicateRoutine(routine.id));
    if (res) {
      notifyCountersChanged();
      router.push(`/programas/${res.routineId}`);
    }
  }

  async function saveTitle(text: string) {
    setTitle(null);
    const name = text.trim();
    if (!routine || !name || name === routine.name) return;
    await b.run(() => builder.renameRoutine(routine.id, name));
  }

  if (b.failed || (routine && routine.readOnly)) {
    return (
      <View style={styles.root}>
        <Text variant="panelTitle">{routine ? 'Solo lectura' : 'Esta rutina ya no está'}</Text>
        <Text variant="bodyM" color="textBody">
          {routine
            ? 'Es un programa de otro profe: se mira, pero no se edita.'
            : 'Puede que la hayas archivado o borrado desde el teléfono.'}
        </Text>
        <Pressable accessibilityRole="link" onPress={() => router.navigate('/programas')}>
          <Text variant="authRowTitle" color="accent">
            Volver a Programas
          </Text>
        </Pressable>
      </View>
    );
  }
  if (!routine) {
    return (
      <View style={styles.root}>
        <LoadingState />
      </View>
    );
  }

  const visible = wide ? 4 : 3;
  const panelOpen = selected !== null;
  const gridWidth = Math.max(0, areaWidth - (panelOpen ? SIDE_PANEL_WIDTH + GAP : 0));
  const available = Math.max(0, gridWidth - ADD_DAY_WIDTH - GAP);
  const full = Math.max(MIN_COLUMN, Math.floor((gridWidth - (visible - 1) * GAP) / visible));
  // Fewer days than fit: they share the room left by «+ Día»; more: each takes its 1/visible and scrolls.
  const shared = Math.max(MIN_COLUMN, Math.floor(available / Math.max(1, days.length)) - GAP);
  const width = days.length > 0 && days.length < visible ? Math.min(full, shared) : full;
  const clipCanPaste = b.clip !== null;

  const ops = (day: RoutineDayDetail): DayOps => ({
    nameOf,
    active,
    selectedId: selected?.plannedId ?? null,
    lit: b.lit,
    cellError,
    copied: b.copiedDayId === day.id,
    canPaste: clipCanPaste,
    menuOpen: menuDayId === day.id,
    registerCell: (key, el) => {
      if (el) cellRefs.current.set(key, el);
      else cellRefs.current.delete(key);
    },
    registerAdd: (id, el) => {
      if (el) addRefs.current.set(id, el);
      else addRefs.current.delete(id);
    },
    onFocusCell: (cell) => {
      setMenuDayId(null);
      setActive(cell);
      setActiveDayId(cell.dayId);
    },
    onSelectRow: (dayId, plannedId) => {
      setMenuDayId(null);
      setSelected({ dayId, plannedId });
      setActiveDayId(dayId);
    },
    onCommit,
    onCellKey,
    onAddExercise: (id) => setPickerDayId(id),
    onOpenMenu: setMenuDayId,
    onMenu: (id, action) => void menu(id, action),
    onRename: (id, name) => void b.run(() => builder.renameDay(id, name)),
    onActivate: setActiveDayId,
  });

  const selectedDay = selected ? days.find((d) => d.id === selected.dayId) : undefined;
  const selectedPlanned = selectedDay?.exercises.find((e) => e.id === selected?.plannedId);
  const pickerDay = days.find((d) => d.id === pickerDayId);

  return (
    <View style={styles.root}>
      {menuDayId ? (
        <Pressable
          accessibilityLabel="Cerrar el menú"
          style={styles.overlay}
          onPress={() => setMenuDayId(null)}
        />
      ) : null}
      <View style={styles.header}>
        <View style={styles.headTexts}>
          <Text variant="panelEyebrow" color="textSecondary">
            {`RUTINA · ${days.length} ${days.length === 1 ? 'DÍA' : 'DÍAS'} · SE REPITE CADA SEMANA · GUARDADO`}
          </Text>
          {editingTitle ? (
            <TextInput
              autoFocus
              selectTextOnFocus
              accessibilityLabel="Nombre de la rutina"
              value={title ?? routine.name}
              onChangeText={setTitle}
              onBlur={() => {
                setEditingTitle(false);
                void saveTitle(title ?? routine.name);
              }}
              onKeyPress={(e) => {
                const key = (e.nativeEvent as { key?: string }).key;
                if (key === 'Enter') {
                  void saveTitle(title ?? routine.name);
                  setEditingTitle(false);
                  // A new routine goes straight to its first day (focusing «+ Día» would also press it).
                  if (days.length === 0) void addDay();
                }
                if (key === 'Escape') {
                  setTitle(null);
                  setEditingTitle(false);
                }
              }}
              maxLength={40}
              style={styles.title}
              selectionColor={colors.accent}
              placeholderTextColor={colors.textTertiary}
            />
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Nombre de la rutina"
              onPress={() => setEditingTitle(true)}
              style={styles.titleRead}
            >
              <Text variant="panelTitle" numberOfLines={1}>
                {routine.name}
              </Text>
            </Pressable>
          )}
        </View>
        <View style={styles.headButtons}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Duplicar rutina"
            onPress={() => void duplicateRoutine()}
            style={styles.headButton}
          >
            <Icon name="copy" size={18} color="textPrimary" />
            <Text variant="authRowTitle">Duplicar rutina</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Asignar a alumnos"
            onPress={() => setAssigning(true)}
            style={[styles.headButton, styles.headPrimary]}
          >
            <Icon name="students" size={18} color="onAccent" />
            <Text variant="authRowTitle" color="onAccent">
              Asignar a alumnos
            </Text>
          </Pressable>
        </View>
      </View>

      <View
        style={styles.area}
        onLayout={(e) => {
          setAreaWidth(e.nativeEvent.layout.width);
          setAreaHeight(e.nativeEvent.layout.height);
        }}
      >
        <ScrollView style={styles.vertical} showsVerticalScrollIndicator={false}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={[styles.columns, { minHeight: Math.max(0, areaHeight - 4) }]}>
              {days.map((day) => (
                <BuilderDay
                  key={day.id}
                  day={day}
                  width={width}
                  ops={ops(day)}
                  renaming={renamingDayId === day.id}
                  onRenamed={() => {
                    setRenamingDayId(null);
                  }}
                />
              ))}
              <Pressable
                ref={(el) => {
                  addDayRef.current = el as unknown as FocusHandle | null;
                }}
                accessibilityRole="button"
                accessibilityLabel="Agregar día"
                onPress={() => void addDay()}
                style={[styles.addDay, days.length === 0 && styles.addDayEmpty]}
              >
                <Icon name="add" size={18} color="textSecondary" />
                <Text variant="authRowTitleSemi" color="textSecondary">
                  Día
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </ScrollView>
        {selected && selectedDay && selectedPlanned ? (
          <ScrollView style={styles.panelScroll} showsVerticalScrollIndicator={false}>
            <BuilderSidePanel
              day={selectedDay}
              planned={selectedPlanned}
              exercise={b.exercises.get(selectedPlanned.exerciseId)}
              nameOf={nameOf}
              onRest={(s) =>
                void b.run(() => builder.setRest(selectedPlanned.id, selectedDay.id, s))
              }
              onNote={(text) =>
                void repos.exercises
                  .setNotes(selectedPlanned.exerciseId, text || null)
                  .then(() => b.reload())
                  .catch(() => b.say('Este ejercicio no admite nota fija.', false))
              }
              onGroupNext={() =>
                void b.run(() => builder.groupWithNext(selectedPlanned.id, selectedDay.id))
              }
              onUngroup={() =>
                void b.run(() => builder.ungroup(selectedPlanned.id, selectedDay.id))
              }
              onRemove={() => void removeExercise(selectedDay.id, selectedPlanned.id)}
              onClose={() => setSelected(null)}
            />
          </ScrollView>
        ) : null}
      </View>
      {wide ? <BuilderShortcuts /> : null}
      <BuilderToast toast={b.toast} onUndo={() => void b.undo()} />
      <ExercisePickerDialog
        visible={pickerDay !== undefined}
        dayName={pickerDay?.name ?? ''}
        onPick={(e) => void pick(e)}
        onClose={() => setPickerDayId(null)}
      />
      {assigning ? (
        <AssignDialog routineId={routine.id} onClose={() => setAssigning(false)} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    minHeight: 0,
    paddingTop: 28,
    paddingHorizontal: 32,
    paddingBottom: 20,
    gap: space.lg,
    backgroundColor: colors.background,
  },
  overlay: { ...StyleSheet.absoluteFill, zIndex: 10 },
  header: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md },
  headTexts: { flex: 1, minWidth: 0, gap: 2 },
  title: {
    ...inputType.displayLInput,
    padding: 0,
    height: 46,
    color: colors.textPrimary,
  },
  titleRead: { height: 46, justifyContent: 'center' },
  headButtons: { flexDirection: 'row', gap: space.sm + 2 },
  headPrimary: { backgroundColor: colors.accent, borderColor: colors.accent },
  headButton: {
    height: 44,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    borderRadius: radii.lg - 2,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  // Above the click-away layer, so the day menu (inside the grid) can be clicked.
  area: { flex: 1, minHeight: 0, flexDirection: 'row', gap: GAP, zIndex: 20 },
  vertical: { flex: 1, minWidth: 0 },
  columns: { flexDirection: 'row', gap: GAP, alignItems: 'stretch' },
  addDay: {
    width: ADD_DAY_WIDTH,
    height: 56,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  addDayEmpty: { borderColor: colors.accentBorder },
  panelScroll: { width: SIDE_PANEL_WIDTH, flexGrow: 0 },
});
