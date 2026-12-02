import { summarizePlannedSets, type PlannedExercise } from '@gym/core';
import { StyleSheet, View } from 'react-native';

import { restLabel } from '../lib/planFormat';
import { DEFAULT_REST_SECONDS } from '../lib/rest';
import { colors, radii, space, stroke } from '../theme';

import { Icon } from './icons';
import { GroupBadge } from './GroupBadge';
import { MoveArrows } from './MoveArrows';
import { PressableScale } from './PressableScale';
import { SelectCheck } from './SelectCheck';
import { Text } from './Text';

interface PlannedExerciseRowProps {
  planned: PlannedExercise;
  name: string;
  /** 1-based position shown in accent. */
  position: number;
  canMoveUp: boolean;
  canMoveDown: boolean;
  /** Opens the edit sheet. */
  onOpen: () => void;
  onMove: (delta: -1 | 1) => void;
  /** Inside a group: "A1" replaces the number and the rest (the group's) is not shown. */
  groupLabel?: string;
  /** Group select mode: the row toggles instead of opening, arrows are hidden. */
  select?: { selected: boolean; disabled: boolean; onToggle: () => void };
}

/**
 * Closed row of a planned exercise (design/P07b): number, name, summary ("4 × 8-10" or
 * "5 · 3 · 1 · AMRAP" + POR SERIE), rest and note. The whole row opens the sheet; only the
 * stacked up/down buttons act on their own. No inputs and no trash.
 */
export function PlannedExerciseRow({
  planned,
  name,
  position,
  canMoveUp,
  canMoveDown,
  onOpen,
  onMove,
  groupLabel,
  select,
}: PlannedExerciseRowProps) {
  const perSet = planned.repsMode === 'perSet';
  const summary = summarizePlannedSets(planned);
  const unset = planned.restSeconds === undefined;
  const rest = restLabel(planned.restSeconds ?? DEFAULT_REST_SECONDS);
  const spokenRest = unset ? `descanso por defecto ${rest}` : `descanso ${rest}`;
  const note = planned.notes?.trim();

  return (
    <View style={styles.row}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={
          select
            ? `${select.selected ? 'Quitar de la selección' : 'Seleccionar'} ${name}`
            : `Editar ${name}: ${perSet ? `${planned.plannedSets.length} series, reps ${planned.plannedSets.map((s) => s.reps).join(', ')}` : summary}${groupLabel ? `, ${groupLabel}` : `, ${spokenRest}`}`
        }
        accessibilityState={select ? { checked: select.selected } : undefined}
        onPress={select ? select.onToggle : onOpen}
        disabled={select?.disabled && !select.selected}
        scaleTo={0.99}
        style={[styles.main, select?.disabled && !select.selected && styles.off]}
      >
        {select ? (
          <View style={styles.check}>
            <SelectCheck selected={select.selected} />
          </View>
        ) : groupLabel ? (
          <View style={styles.badge}>
            <GroupBadge label={groupLabel} />
          </View>
        ) : (
          <Text variant="numRow" color="accent" style={styles.position}>
            {position}
          </Text>
        )}
        <View style={styles.body}>
          <Text variant="rowName" numberOfLines={groupLabel ? 2 : 1}>
            {name}
          </Text>
          <View style={styles.summaryRow}>
            <Text variant="numSummary" numberOfLines={1} style={styles.summary}>
              {summary}
            </Text>
            {perSet ? (
              <View style={styles.tag}>
                <Text variant="tag" color="textBody">
                  Por serie
                </Text>
              </View>
            ) : null}
          </View>
          <View style={styles.restRow}>
            {groupLabel ? null : (
              <>
                <Icon name="clock" size={14} color="textSecondary" />
                <Text
                  variant="numS"
                  color={unset ? 'textTertiary' : 'textBody'}
                  style={styles.rest}
                >
                  {rest}
                </Text>
              </>
            )}
            {note ? (
              <Text variant="caption" numberOfLines={1} style={styles.note}>
                {groupLabel ? note : `· ${note}`}
              </Text>
            ) : null}
          </View>
        </View>
      </PressableScale>
      {select ? null : (
        <MoveArrows name={name} canMoveUp={canMoveUp} canMoveDown={canMoveDown} onMove={onMove} />
      )}
    </View>
  );
}

const POSITION_WIDTH = 40;

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  main: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'stretch' },
  off: { opacity: 0.4 },
  check: { width: POSITION_WIDTH + 8, paddingTop: space.md, alignItems: 'center' },
  badge: { width: POSITION_WIDTH + 8, paddingTop: space.md + 2, alignItems: 'center' },
  position: { width: POSITION_WIDTH, paddingTop: space.md, textAlign: 'center' },
  body: {
    flex: 1,
    minWidth: 0,
    gap: space.xs,
    paddingTop: space.sm + 2,
    paddingBottom: space.md,
    paddingRight: space.sm + 2,
  },
  summaryRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm },
  summary: { flexShrink: 1 },
  tag: {
    paddingHorizontal: space.sm - 1,
    paddingVertical: 2,
    borderRadius: radii.sm - 2,
    borderWidth: stroke.hairline,
    borderColor: colors.borderStrong,
  },
  restRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 2, minWidth: 0 },
  rest: { flexShrink: 0 },
  note: { flexShrink: 1, minWidth: 0 },
});
