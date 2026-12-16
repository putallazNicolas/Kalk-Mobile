import type { ID, PlannedExercise, RoutineDayDetail } from '@gym/core';
import { useRef, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type TextInputInstance,
  type TextInputKeyPressEvent,
} from 'react-native';

import {
  applyPercent,
  cellId,
  changesOf,
  COLUMN_LABEL,
  COLUMNS,
  editCell,
  effective,
  fieldFor,
  moveAssignCell,
  parsePercent,
  type AssignCell,
  type AssignMove,
  type Overrides,
} from '../../lib/panel/assign';
import { cellText } from '../../lib/panel/cells';
import { colors, inputType, radii, space, stroke } from '../../theme';
import { Text } from '../Text';

export interface AssignStudentColumn {
  userId: ID;
  displayName: string;
}

const NAME_WIDTH = 220;
const CELL_WIDTH = 60;
const HEAD_HEIGHT = 92;
const DAY_HEIGHT = 30;
const ROW_HEIGHT = 44;

/**
 * The adjustment table of the assign window (design/S13 «AssignDialog»): a row per exercise and, for
 * each student, Ser. / Reps / Kg. A dot marks what differs from the program; the header of a student
 * takes «-10%». Tab / Shift+Tab move along the row, Enter / Shift+Enter down / up (like the builder).
 * Everything stays as a draft in `overrides` until the coach confirms.
 */
export function AssignTable({
  days,
  names,
  students,
  overrides,
  onChange,
  disabled = false,
}: {
  days: readonly RoutineDayDetail[];
  names: ReadonlyMap<ID, string>;
  students: readonly AssignStudentColumn[];
  overrides: Overrides;
  onChange: (next: Overrides) => void;
  disabled?: boolean;
}) {
  const rows = days.flatMap((d) => d.exercises);
  const ids = students.map((s) => s.userId);
  const refs = useRef(new Map<string, TextInputInstance>());
  const [error, setError] = useState<string | null>(null);

  const focusCell = (cell: AssignCell) => refs.current.get(cellId(cell))?.focus();
  const go = (from: AssignCell, move: AssignMove) => {
    const target = moveAssignCell(rows, ids, from, move);
    if (target) focusCell(target);
  };
  const commit = (cell: AssignCell, base: PlannedExercise, text: string): boolean => {
    const r = editCell(overrides, cell, base, text);
    if (!r.ok) {
      setError(r.error);
      return false;
    }
    setError(null);
    onChange(r.overrides);
    return true;
  };

  return (
    <View style={styles.root}>
      <View style={styles.layout}>
        <View style={styles.nameColumn}>
          <View style={[styles.headSpacer, styles.nameCell]} />
          {days.map((day) => (
            <View key={day.id}>
              <View style={styles.dayRow}>
                <Text variant="panelEyebrow" color="textSecondary" numberOfLines={1}>
                  {day.name}
                </Text>
              </View>
              {day.exercises.map((e) => (
                <View key={e.id} style={[styles.row, styles.nameCell]}>
                  <Text variant="authRowTitleSemi" numberOfLines={1}>
                    {names.get(e.exerciseId) ?? 'Ejercicio'}
                  </Text>
                </View>
              ))}
            </View>
          ))}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator style={styles.scroll}>
          <View>
            <View style={styles.headRow}>
              {students.map((s) => (
                <StudentHead
                  key={s.userId}
                  student={s}
                  changes={changesOf(overrides, s.userId)}
                  disabled={disabled}
                  onPercent={(p) => onChange(applyPercent(overrides, s.userId, days, p))}
                />
              ))}
            </View>
            {days.map((day) => (
              <View key={day.id}>
                <View style={styles.dayRow} />
                {day.exercises.map((e) => (
                  <View key={e.id} style={styles.row}>
                    {students.map((s) => (
                      <View key={s.userId} style={styles.group}>
                        {COLUMNS.map((column) => (
                          <CellInput
                            key={column}
                            label={`${s.displayName}, ${names.get(e.exerciseId) ?? 'Ejercicio'}, ${COLUMN_LABEL[column]}`}
                            cell={{ studentId: s.userId, plannedId: e.id, column }}
                            base={e}
                            override={overrides[s.userId]?.[e.id]}
                            disabled={disabled}
                            register={(c, ref) => {
                              if (ref) refs.current.set(cellId(c), ref);
                              else refs.current.delete(cellId(c));
                            }}
                            onCommit={commit}
                            onMove={go}
                          />
                        ))}
                      </View>
                    ))}
                  </View>
                ))}
              </View>
            ))}
          </View>
        </ScrollView>
      </View>
      {error ? (
        <Text variant="authNote" color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : (
        <Text variant="hint" color="textTertiary">
          Tab y Enter se mueven por la tabla. El punto naranja marca lo que cambia respecto del
          programa. En el nombre de cada alumno podés escribir «-10%».
        </Text>
      )}
    </View>
  );
}

function StudentHead({
  student,
  changes,
  disabled,
  onPercent,
}: {
  student: AssignStudentColumn;
  changes: number;
  disabled: boolean;
  onPercent: (percent: number) => void;
}) {
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);
  const submit = () => {
    if (text.trim() === '') return;
    const p = parsePercent(text);
    setBad(p === null);
    if (p === null) return;
    onPercent(p);
    setText('');
  };
  return (
    <View style={styles.head}>
      <Text variant="authRowTitle" numberOfLines={1}>
        {student.displayName}
      </Text>
      <Text variant="caption" color={changes > 0 ? 'accent' : 'textTertiary'} numberOfLines={1}>
        {changes > 0 ? `${changes} ${changes === 1 ? 'cambio' : 'cambios'}` : 'Igual al programa'}
      </Text>
      <TextInput
        accessibilityLabel={`Porcentaje para ${student.displayName}`}
        value={text}
        onChangeText={(t) => {
          setText(t);
          setBad(false);
        }}
        onSubmitEditing={submit}
        onBlur={submit}
        editable={!disabled}
        placeholder="-10%"
        placeholderTextColor={colors.textDisabled}
        selectionColor={colors.accent}
        style={[styles.percent, bad && styles.bad]}
      />
      <View style={styles.subHead}>
        {COLUMNS.map((c) => (
          <Text key={c} variant="panelEyebrow" color="textTertiary" style={styles.sub}>
            {COLUMN_LABEL[c]}
          </Text>
        ))}
      </View>
    </View>
  );
}

function CellInput({
  label,
  cell,
  base,
  override,
  disabled,
  register,
  onCommit,
  onMove,
}: {
  label: string;
  cell: AssignCell;
  base: PlannedExercise;
  override: Overrides[ID][ID] | undefined;
  disabled: boolean;
  register: (cell: AssignCell, ref: TextInputInstance | null) => void;
  onCommit: (cell: AssignCell, base: PlannedExercise, text: string) => boolean;
  onMove: (from: AssignCell, move: AssignMove) => void;
}) {
  const field = fieldFor(base, cell.column);
  const shown = cellText(effective(base, override), field);
  const differs = cellText(base, field).text !== shown.text;
  const [draft, setDraft] = useState<string | null>(null);
  const finish = () => {
    if (draft !== null && draft !== shown.text) onCommit(cell, base, draft);
    setDraft(null);
  };
  const onKey = (e: TextInputKeyPressEvent) => {
    const { key, shiftKey } = e.nativeEvent as { key: string; shiftKey?: boolean };
    if (key !== 'Tab' && key !== 'Enter') return;
    (e as unknown as { preventDefault?: () => void }).preventDefault?.();
    if (draft !== null && draft !== shown.text && !onCommit(cell, base, draft)) return;
    setDraft(null);
    const move: AssignMove =
      key === 'Tab' ? (shiftKey ? 'prev' : 'next') : shiftKey ? 'up' : 'down';
    onMove(cell, move);
  };
  return (
    <View style={styles.cellBox}>
      <TextInput
        ref={(ref) => register(cell, ref)}
        accessibilityLabel={label}
        value={draft ?? shown.text}
        onChangeText={setDraft}
        onBlur={finish}
        onKeyPress={onKey}
        onFocus={() => setDraft(shown.text)}
        editable={!disabled}
        selectTextOnFocus
        selectionColor={colors.accent}
        style={[styles.cell, differs && styles.cellDiffers]}
      />
      {differs ? <View style={styles.dot} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.sm },
  layout: { flexDirection: 'row' },
  scroll: { flex: 1 },
  nameColumn: { width: NAME_WIDTH },
  headSpacer: { height: HEAD_HEIGHT },
  headRow: { flexDirection: 'row', height: HEAD_HEIGHT },
  nameCell: { paddingRight: space.md },
  dayRow: { height: DAY_HEIGHT, justifyContent: 'flex-end' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    height: ROW_HEIGHT,
    borderTopWidth: stroke.hairline,
    borderTopColor: colors.divider,
  },
  head: { width: CELL_WIDTH * 3 + space.md, gap: 2, paddingRight: space.md },
  group: { width: CELL_WIDTH * 3 + space.md, flexDirection: 'row', paddingRight: space.md },
  subHead: { flexDirection: 'row' },
  sub: { width: CELL_WIDTH },
  percent: {
    height: 30,
    paddingHorizontal: space.sm,
    borderRadius: radii.sm,
    backgroundColor: colors.background,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
    color: colors.textPrimary,
    ...inputType.emailInput,
  },
  bad: { borderColor: colors.danger },
  cellBox: { width: CELL_WIDTH, justifyContent: 'center' },
  cell: {
    height: 36,
    marginRight: space.xs,
    borderRadius: radii.sm,
    backgroundColor: colors.background,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
    textAlign: 'center',
    color: colors.textPrimary,
    ...inputType.emailInput,
  },
  cellDiffers: { borderColor: colors.accent },
  dot: {
    position: 'absolute',
    top: 2,
    right: 6,
    width: 6,
    height: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.accent,
  },
});
