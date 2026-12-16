import {
  MAX_REST_SECONDS,
  REST_STEP_SECONDS,
  type Exercise,
  type PlannedExercise,
  type RoutineDayDetail,
} from '@gym/core';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { restLabel } from '../../lib/planFormat';
import { colors, inputType, radii, space } from '../../theme';
import { Icon } from '../icons';
import { Text } from '../Text';

export const SIDE_PANEL_WIDTH = 360;

/**
 * The side panel (W-4a, 360): what does not fit in a cell. Rest after each set, the fixed note of the
 * exercise, the group (superset) and removing it from the day.
 */
export function BuilderSidePanel({
  day,
  planned,
  exercise,
  nameOf,
  onRest,
  onNote,
  onGroupNext,
  onUngroup,
  onRemove,
  onClose,
}: {
  day: RoutineDayDetail;
  planned: PlannedExercise;
  exercise: Exercise | undefined;
  nameOf: (exerciseId: string) => string;
  onRest: (seconds: number | null) => void;
  onNote: (text: string) => void;
  onGroupNext: () => void;
  onUngroup: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const name = nameOf(planned.exerciseId);
  const rest = planned.restSeconds;
  const [note, setNote] = useState<{ for: string; text: string } | null>(null);
  const shownNote = note?.for === planned.exerciseId ? note.text : (exercise?.notes ?? '');
  const at = day.exercises.findIndex((e) => e.id === planned.id);
  const next = day.exercises[at + 1];
  const members = planned.groupId
    ? day.exercises.filter((e) => e.groupId === planned.groupId && e.id !== planned.id)
    : [];
  const canGroup = next !== undefined && next.groupId === undefined;
  return (
    <View style={styles.panel} accessibilityLabel={`Opciones de ${name}`}>
      <View style={styles.head}>
        <View style={styles.headTexts}>
          <Text variant="panelEyebrow" color="textSecondary">
            {`EJERCICIO · ${day.name.toUpperCase()}`}
          </Text>
          <Text variant="displayS" numberOfLines={2}>
            {name}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cerrar el panel"
          onPress={onClose}
          style={styles.close}
        >
          <Icon name="close" size={18} color="textSecondary" />
        </Pressable>
      </View>

      <Section title="DESCANSO ENTRE SERIES">
        <View style={styles.stepper}>
          <Step
            label="Menos descanso"
            glyph="minus"
            disabled={rest === undefined || rest <= 0}
            onPress={() => onRest(Math.max(0, (rest ?? 0) - REST_STEP_SECONDS))}
          />
          <Text
            variant="numL"
            style={styles.rest}
            accessibilityLabel={`Descanso: ${rest === undefined ? 'el de la app' : restLabel(rest)}`}
          >
            {rest === undefined ? '—' : restLabel(rest)}
          </Text>
          <Step
            label="Más descanso"
            glyph="add"
            disabled={rest !== undefined && rest >= MAX_REST_SECONDS}
            onPress={() => onRest(Math.min(MAX_REST_SECONDS, (rest ?? 0) + REST_STEP_SECONDS))}
          />
        </View>
        <View style={styles.chips}>
          {[60, 90, 120, 180].map((s) => (
            <Pressable
              key={s}
              accessibilityRole="button"
              accessibilityLabel={`Descanso de ${restLabel(s)}`}
              onPress={() => onRest(s)}
              style={[styles.chip, rest === s && styles.chipOn]}
            >
              <Text variant="pill" color={rest === s ? 'onAccent' : 'textBody'}>
                {restLabel(s)}
              </Text>
            </Pressable>
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sin descanso"
            onPress={() => onRest(0)}
            style={[styles.chip, rest === 0 && styles.chipOn]}
          >
            <Text variant="pill" color={rest === 0 ? 'onAccent' : 'textBody'}>
              Sin descanso
            </Text>
          </Pressable>
          {rest !== undefined ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Usar el descanso de la app"
              onPress={() => onRest(null)}
              style={styles.chip}
            >
              <Text variant="pill" color="textBody">
                El de la app
              </Text>
            </Pressable>
          ) : null}
        </View>
      </Section>

      <Section title="NOTA FIJA DEL EJERCICIO">
        <TextInput
          accessibilityLabel="Nota fija"
          multiline
          value={shownNote}
          placeholder="Una indicación que el alumno ve siempre en este ejercicio"
          placeholderTextColor={colors.textTertiary}
          selectionColor={colors.accent}
          onChangeText={(text) => setNote({ for: planned.exerciseId, text })}
          onBlur={() => {
            if (
              note &&
              note.for === planned.exerciseId &&
              note.text.trim() !== (exercise?.notes ?? '')
            ) {
              onNote(note.text.trim());
            }
          }}
          style={styles.note}
        />
      </Section>

      <Section title="GRUPO">
        {planned.groupId ? (
          <>
            <Text variant="bodyM" color="textBody">
              {`En un grupo con ${members.map((m) => nameOf(m.exerciseId)).join(', ')}.`}
            </Text>
            <Action label="Desagrupar" onPress={onUngroup} />
          </>
        ) : (
          <Action label="Agrupar con el siguiente" disabled={!canGroup} onPress={onGroupNext} />
        )}
        {planned.groupId && canGroup ? (
          <Action label="Sumar el siguiente al grupo" onPress={onGroupNext} />
        ) : null}
      </Section>

      <Action label="Quitar del día" danger onPress={onRemove} />
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text variant="panelEyebrow" color="textSecondary">
        {title}
      </Text>
      {children}
    </View>
  );
}

function Step({
  label,
  glyph,
  disabled,
  onPress,
}: {
  label: string;
  glyph: 'add' | 'minus';
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.step, disabled && styles.stepOff]}
    >
      <Icon name={glyph} size={20} color={disabled ? 'textDisabled' : 'textPrimary'} />
    </Pressable>
  );
}

function Action({
  label,
  onPress,
  disabled,
  danger,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled === true }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.action, danger && styles.actionDanger, disabled && styles.stepOff]}
    >
      <Text
        variant="authRowTitle"
        color={danger ? 'danger' : disabled ? 'textDisabled' : 'textPrimary'}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: {
    width: SIDE_PANEL_WIDTH,
    padding: 20,
    gap: space.xl,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
  },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  headTexts: { flex: 1, minWidth: 0, gap: 4 },
  close: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  section: { gap: space.sm + 2 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  rest: { flex: 1, textAlign: 'center' },
  step: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepOff: { opacity: 0.5 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    paddingHorizontal: 12,
    height: 32,
    borderRadius: radii.pill,
    backgroundColor: colors.fillFaint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: colors.accent },
  note: {
    ...inputType.bodySInput,
    minHeight: 80,
    padding: 12,
    textAlignVertical: 'top',
    color: colors.textPrimary,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  action: {
    height: 44,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionDanger: { borderColor: colors.dangerBorder },
});
