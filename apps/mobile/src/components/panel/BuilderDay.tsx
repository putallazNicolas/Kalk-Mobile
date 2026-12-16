import type { ID, PlannedExercise, RoutineDayDetail } from '@gym/core';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import {
  fieldsOf,
  cellKey,
  cellText,
  parseCell,
  type Cell,
  type CellField,
} from '../../lib/panel/cells';
import { colors, inputType, radii, space } from '../../theme';
import { Icon } from '../icons';
import { Text } from '../Text';

import { BuilderCell, type CellKey, type FocusHandle } from './BuilderCell';

export type DayMenuAction = 'copy' | 'paste' | 'duplicate' | 'left' | 'rename' | 'delete';

export interface DayOps {
  nameOf: (exerciseId: ID) => string;
  active: Cell | null;
  selectedId: ID | null;
  lit: ReadonlySet<ID>;
  /** Cell key → error text for the row below it. */
  cellError: { key: string; text: string } | null;
  copied: boolean;
  canPaste: boolean;
  menuOpen: boolean;
  registerCell: (key: string, input: FocusHandle | null) => void;
  registerAdd: (dayId: ID, el: FocusHandle | null) => void;
  onFocusCell: (cell: Cell) => void;
  onSelectRow: (dayId: ID, plannedId: ID) => void;
  onCommit: (cell: Cell, text: string) => Promise<string | null>;
  onCellKey: (cell: Cell, e: CellKey) => void | Promise<void>;
  onAddExercise: (dayId: ID) => void;
  onOpenMenu: (dayId: ID | null) => void;
  onMenu: (dayId: ID, action: DayMenuAction) => void;
  onRename: (dayId: ID, name: string) => void;
  onActivate: (dayId: ID) => void;
}

const LABELS: Record<CellField, string> = {
  sets: 'Series',
  reps: 'Reps',
  duration: 'Tiempo',
  kg: 'Peso en kilos',
};
const WIDTHS: Record<CellField, number> = { sets: 48, reps: 64, duration: 64, kg: 64 };

/** One day of the routine as a column (design/W4): name, ⋯ menu, a row of cells per exercise. */
export function BuilderDay({
  day,
  width,
  ops,
  renaming,
  onRenamed,
}: {
  day: RoutineDayDetail;
  width: number;
  ops: DayOps;
  renaming: boolean;
  onRenamed: () => void;
}) {
  const hasActive = ops.active?.dayId === day.id;
  return (
    <View
      style={[styles.column, { width }, ops.copied && styles.copied, ops.menuOpen && styles.raised]}
    >
      <View style={styles.head}>
        {renaming ? (
          <RenameField
            initial={day.name}
            onDone={(name) => {
              if (name !== null && name.trim() && name.trim() !== day.name) {
                ops.onRename(day.id, name);
              }
              onRenamed();
            }}
          />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Día ${day.name}`}
            onPress={() => ops.onActivate(day.id)}
            style={styles.titleTap}
          >
            <Text variant="displayS" numberOfLines={1}>
              {day.name}
            </Text>
          </Pressable>
        )}
        {ops.copied ? (
          <View style={styles.copiedTag}>
            <Text variant="pill" color="textBody">
              COPIADO
            </Text>
          </View>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Más opciones de ${day.name}`}
          accessibilityState={{ expanded: ops.menuOpen }}
          onPress={() => ops.onOpenMenu(ops.menuOpen ? null : day.id)}
          style={styles.more}
        >
          <Icon name="more" size={20} color="textSecondary" />
        </Pressable>
      </View>
      {ops.menuOpen ? <DayMenu dayId={day.id} ops={ops} /> : null}
      <View style={styles.rows}>
        {day.exercises.map((e) => (
          <ExerciseRow key={e.id} day={day} exercise={e} ops={ops} />
        ))}
        <Pressable
          ref={(el) => ops.registerAdd(day.id, el as unknown as FocusHandle | null)}
          accessibilityRole="button"
          accessibilityLabel={`Agregar ejercicio a ${day.name}`}
          onPress={() => ops.onAddExercise(day.id)}
          onFocus={() => ops.onActivate(day.id)}
          style={[styles.add, hasActive && styles.addActive]}
        >
          <Icon name="add" size={16} color="textSecondary" />
          <Text variant="authRowTitleSemi" color="textSecondary">
            Ejercicio
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function ExerciseRow({
  day,
  exercise,
  ops,
}: {
  day: RoutineDayDetail;
  exercise: PlannedExercise;
  ops: DayOps;
}) {
  const name = ops.nameOf(exercise.exerciseId);
  const lit = ops.lit.has(exercise.id);
  const selected = ops.selectedId === exercise.id;
  const grouped = exercise.groupId !== undefined;
  return (
    <View style={[styles.row, grouped && styles.grouped]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Ejercicio ${name}`}
        accessibilityState={{ selected }}
        onPress={() => ops.onSelectRow(day.id, exercise.id)}
      >
        <Text
          variant="authRowTitleSemi"
          numberOfLines={1}
          color={selected ? 'accent' : 'textPrimary'}
        >
          {name}
        </Text>
      </Pressable>
      <View style={styles.cells}>
        {fieldsOf(exercise).map((field, i) => {
          const cell: Cell = { dayId: day.id, plannedId: exercise.id, field };
          const key = cellKey(cell);
          const { text, mixed } = cellText(exercise, field);
          const focused = ops.active !== null && cellKey(ops.active) === key;
          return (
            <View key={field} style={styles.cellGroup}>
              {i === 1 ? (
                <Text variant="caption" color="textTertiary" style={styles.times}>
                  ×
                </Text>
              ) : null}
              <BuilderCell
                label={`${LABELS[field]} de ${name}`}
                value={text}
                width={WIDTHS[field]}
                {...(field === 'kg' ? { placeholder: '—' } : {})}
                focused={focused}
                error={ops.cellError?.key === key}
                lit={lit}
                inputRef={(el) => ops.registerCell(key, el)}
                onFocus={() => ops.onFocusCell(cell)}
                validate={(t) => {
                  const parsed = parseCell(exercise, field, t);
                  return parsed.ok ? null : parsed.error;
                }}
                onCommit={(t) => ops.onCommit(cell, t)}
                onKey={(e) => ops.onCellKey(cell, e)}
              />
              {field === 'kg' ? (
                <Text variant="caption" color="textTertiary">
                  {mixed ? '' : 'kg'}
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>
      {ops.cellError?.key.startsWith(`${exercise.id}:`) ? (
        <Text variant="caption" color="danger" accessibilityRole="alert">
          {ops.cellError.text}
        </Text>
      ) : null}
    </View>
  );
}

function RenameField({
  initial,
  onDone,
}: {
  initial: string;
  onDone: (name: string | null) => void;
}) {
  const [text, setText] = useState(initial);
  const done = useRef(false);
  const finish = (name: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(name);
  };
  return (
    <TextInput
      autoFocus
      selectTextOnFocus
      accessibilityLabel="Nombre del día"
      value={text}
      onChangeText={setText}
      onBlur={() => finish(text)}
      onSubmitEditing={() => finish(text)}
      onKeyPress={(e) => {
        if (e.nativeEvent.key === 'Escape') finish(null);
      }}
      maxLength={40}
      placeholderTextColor={colors.textTertiary}
      selectionColor={colors.accent}
      style={styles.renameInput}
    />
  );
}

function DayMenu({ dayId, ops }: { dayId: ID; ops: DayOps }) {
  const items: {
    action: DayMenuAction;
    label: string;
    keys?: string[];
    off?: boolean;
    danger?: boolean;
  }[] = [
    { action: 'copy', label: 'Copiar día', keys: ['⌘', 'C'] },
    { action: 'paste', label: 'Pegar ejercicios acá', keys: ['⌘', 'V'], off: !ops.canPaste },
    { action: 'duplicate', label: 'Duplicar día', keys: ['⌘', 'D'] },
    { action: 'left', label: 'Mover a la izquierda' },
    { action: 'rename', label: 'Renombrar', keys: ['F2'] },
    { action: 'delete', label: 'Borrar día', keys: ['⌫'], danger: true },
  ];
  return (
    <View style={styles.menu} accessibilityRole="menu">
      {items.map((it) => (
        <Pressable
          key={it.action}
          accessibilityRole="menuitem"
          accessibilityLabel={it.label}
          accessibilityState={{ disabled: it.off === true }}
          disabled={it.off}
          onPress={() => ops.onMenu(dayId, it.action)}
          style={styles.item}
        >
          <Text
            variant="authRowTitleSemi"
            color={it.danger ? 'danger' : it.off ? 'textDisabled' : 'textPrimary'}
            style={styles.itemLabel}
          >
            {it.label}
          </Text>
          {it.keys?.map((k) => (
            <Text key={k} variant="panelKey" style={styles.key}>
              {` ${k} `}
            </Text>
          ))}
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  column: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: 'transparent',
    padding: 14,
    gap: space.sm,
  },
  copied: { borderColor: colors.textPrimary },
  raised: { zIndex: 20 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 32 },
  titleTap: { flex: 1, minWidth: 0 },
  copiedTag: {
    paddingHorizontal: space.sm + 2,
    paddingVertical: 3,
    borderRadius: radii.sm,
    backgroundColor: colors.fillFaint,
  },
  more: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  rows: { gap: space.lg, paddingTop: space.xs },
  row: { gap: 6, paddingLeft: 2 },
  grouped: { borderLeftWidth: 3, borderLeftColor: colors.accent, paddingLeft: 8 },
  cells: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cellGroup: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  times: { width: 8, textAlign: 'center' },
  add: {
    height: 42,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  addActive: { borderColor: colors.textSecondary },
  renameInput: {
    ...inputType.titleInput,
    flex: 1,
    minWidth: 0,
    height: 32,
    padding: 0,
    color: colors.textPrimary,
  },
  menu: {
    position: 'absolute',
    top: 48,
    right: 10,
    width: 290,
    padding: 6,
    zIndex: 30,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.borderRaised,
  },
  item: {
    height: 40,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: radii.md,
  },
  itemLabel: { flex: 1 },
  key: { backgroundColor: colors.border, borderRadius: radii.badge, overflow: 'hidden' },
});
