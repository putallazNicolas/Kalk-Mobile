import type { CoachWorkoutItem } from '@gym/core';
import { StyleSheet, View } from 'react-native';

import { workoutDayLabel } from '../../lib/coach/students';
import { changeCount, changesLabel } from '../../lib/coach/workoutDiff';
import { colors, radii, space } from '../../theme';
import { AuthNotice } from '../account/AuthNotice';
import { Icon } from '../icons';
import { PressableScale } from '../PressableScale';
import { Text } from '../Text';

/** «Entrenos» of the profile (design/W3): every workout, newest first; the chosen one has an orange bar. */
export function ProfileWorkoutList({
  items,
  selectedId,
  onSelect,
  nowMs,
  hasMore,
  busy,
  moreFailure,
  onMore,
}: {
  items: readonly CoachWorkoutItem[];
  selectedId: string | null;
  onSelect: (workoutId: string) => void;
  nowMs: number;
  hasMore: boolean;
  busy: boolean;
  moreFailure: 'offline' | string | null;
  onMore: () => void;
}) {
  return (
    <View style={styles.root}>
      <Text variant="panelEyebrow" color="textSecondary">
        ENTRENOS
      </Text>
      {items.length === 0 ? (
        <View style={styles.empty}>
          <Text variant="bodyM" color="textBody" style={styles.center}>
            Todavía no hizo ningún entreno. Cuando entrene, aparece acá.
          </Text>
        </View>
      ) : (
        <View style={styles.card} accessibilityRole="list">
          {items.map((item) => (
            <Row
              key={item.digest.workoutId}
              item={item}
              nowMs={nowMs}
              selected={item.digest.workoutId === selectedId}
              onPress={() => onSelect(item.digest.workoutId)}
            />
          ))}
        </View>
      )}
      {moreFailure ? (
        <AuthNotice
          text={
            moreFailure === 'offline'
              ? 'Sin señal: no pudimos traer los siguientes.'
              : 'No pudimos traer los siguientes entrenos.'
          }
          actionLabel="Reintentar"
          onAction={onMore}
        />
      ) : hasMore ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Ver más entrenos"
          onPress={onMore}
          style={styles.more}
        >
          <Text variant="bodyMSemi" color="accent">
            {busy ? 'Cargando…' : 'Ver más entrenos'}
          </Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

function Row({
  item,
  nowMs,
  selected,
  onPress,
}: {
  item: CoachWorkoutItem;
  nowMs: number;
  selected: boolean;
  onPress: () => void;
}) {
  const { digest } = item;
  const n = changeCount(item.planDiff);
  const minutes = Math.max(1, Math.round(digest.durationSeconds / 60));
  const sets = `${digest.completedSets} ${digest.completedSets === 1 ? 'serie' : 'series'}`;
  const meta = digest.finishedAt ? `${sets} · ${minutes} min` : `${sets} · en curso`;
  const status = item.outsideProgram
    ? 'Fuera del programa'
    : n > 0
      ? changesLabel(n)
      : item.planDiff?.asPlanned
        ? 'Igual al programa'
        : null;
  const accent = n > 0 && !item.outsideProgram;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${digest.name}. ${workoutDayLabel(digest.startedAt, nowMs)}. ${meta}${status ? `. ${status}` : ''}`}
      onPress={onPress}
      scaleTo={0.995}
      style={[styles.row, selected && styles.rowOn]}
    >
      {selected ? <View style={styles.bar} /> : null}
      <View style={styles.top}>
        <Text variant="bodyStrong" numberOfLines={1} style={styles.name}>
          {digest.name}
        </Text>
        <Text variant="caption" color="textSecondary">
          {workoutDayLabel(digest.startedAt, nowMs)}
        </Text>
      </View>
      <View style={styles.meta}>
        <Text variant="caption" numberOfLines={1} style={styles.metaText}>
          {meta}
        </Text>
        {status ? (
          <View style={[styles.pill, accent ? styles.pillAccent : styles.pillPlain]}>
            <Text variant="pill" color={accent ? 'accent' : 'textBody'} numberOfLines={1}>
              {status}
            </Text>
          </View>
        ) : null}
      </View>
      {item.notes ? (
        <View style={styles.noteLine}>
          <Icon name="note" size={12} color="textTertiary" />
          <Text variant="caption" color="textSecondary" numberOfLines={1} style={styles.note}>
            {item.notes}
          </Text>
        </View>
      ) : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.md },
  card: { backgroundColor: colors.surface, borderRadius: radii.xl, padding: 6, gap: 2 },
  row: { paddingHorizontal: 14, paddingVertical: 13, gap: 6, borderRadius: radii.lg },
  rowOn: { backgroundColor: colors.surfaceRaised },
  bar: {
    position: 'absolute',
    left: 0,
    top: 4,
    bottom: 4,
    width: 3,
    borderRadius: radii.xs,
    backgroundColor: colors.accent,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
  },
  name: { flex: 1, minWidth: 0 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  metaText: { flexShrink: 1 },
  pill: {
    paddingHorizontal: space.sm + 2,
    paddingVertical: 3,
    borderRadius: radii.sm,
    flexShrink: 0,
  },
  pillAccent: { backgroundColor: colors.accentMuted },
  pillPlain: { backgroundColor: colors.fillFaint },
  noteLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  note: { flex: 1, fontStyle: 'italic' },
  more: { height: 44, alignItems: 'center', justifyContent: 'center' },
  empty: { paddingVertical: space.xl },
  center: { textAlign: 'center' },
});
