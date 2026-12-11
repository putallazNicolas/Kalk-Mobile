import type { CoachFailure, CoachWorkoutItem, CoachWorkoutsResponse } from '@gym/core';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useCoach } from '../../lib/coach/CoachProvider';
import { workoutDayLabel } from '../../lib/coach/students';
import { changeCount, changesLabel } from '../../lib/coach/workoutDiff';
import type { CoachLoad } from '../../lib/coach/useCoachLoad';
import { colors, radii, space } from '../../theme';
import { AuthNotice } from '../account/AuthNotice';
import { LoadingState } from '../LoadingState';
import { Icon } from '../icons';
import { PressableScale } from '../PressableScale';
import { Text } from '../Text';

import { SignalNotice } from './SignalNotice';

export const WORKOUTS_PAGE = 20;
const PAGE = WORKOUTS_PAGE;

interface Extra {
  /** The first page these belong to: a reload of the first page drops them. */
  base: string;
  items: CoachWorkoutItem[];
  cursor?: string;
  hasMore: boolean;
}

/** «Entrenos» of the StudentProfile (design/S12 P5): newest first, a page at a time. */
export function StudentWorkouts({
  studentId,
  first,
  nowMs,
  onOpen,
}: {
  studentId: string;
  /** The first page, loaded by the profile (it also feeds the streak). */
  first: CoachLoad<CoachWorkoutsResponse>;
  nowMs: number;
  onOpen: (workoutId: string) => void;
}) {
  const { client } = useCoach();
  const [extra, setExtra] = useState<Extra | null>(null);
  const [busy, setBusy] = useState(false);
  const [moreFailure, setMoreFailure] = useState<CoachFailure | null>(null);

  const view = first.view;
  if (!view) {
    if (first.loading) return <LoadingState />;
    return (
      <AuthNotice
        text={
          first.failure === 'offline'
            ? 'Sin señal. Los entrenos se bajan de internet; probá cuando vuelva.'
            : 'No pudimos cargar los entrenos. Probá de nuevo.'
        }
        actionLabel="Reintentar"
        onAction={first.reload}
      />
    );
  }
  const base = view.fetchedAt;
  const mine = extra && extra.base === base ? extra : null;
  const items = [...view.data.workouts, ...(mine?.items ?? [])];
  const hasMore = mine ? mine.hasMore : view.data.hasMore;
  const cursor = mine ? mine.cursor : view.data.cursor;

  async function loadMore() {
    if (busy || !cursor) return;
    setBusy(true);
    setMoreFailure(null);
    const res = await client.workouts(studentId, { limit: PAGE, cursor });
    setBusy(false);
    if (!res.ok) return setMoreFailure(res.reason);
    setExtra({
      base,
      items: [...(mine?.items ?? []), ...res.value.workouts],
      ...(res.value.cursor ? { cursor: res.value.cursor } : {}),
      hasMore: res.value.hasMore,
    });
  }

  return (
    <View style={styles.gap}>
      {view.stale ? (
        <SignalNotice nowMs={nowMs} fetchedAt={view.fetchedAt} onRetry={first.reload} />
      ) : null}
      {items.length === 0 ? (
        <View style={styles.empty}>
          <Text variant="bodyM" color="textBody" style={styles.center}>
            Todavía no hizo ningún entreno. Cuando entrene, aparece acá.
          </Text>
        </View>
      ) : (
        <View style={styles.card}>
          {items.map((item, i) => (
            <WorkoutRow
              key={item.digest.workoutId}
              item={item}
              nowMs={nowMs}
              first={i === 0}
              onPress={() => onOpen(item.digest.workoutId)}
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
          onAction={() => void loadMore()}
        />
      ) : hasMore ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Ver más entrenos"
          onPress={() => void loadMore()}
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

function WorkoutRow({
  item,
  nowMs,
  first,
  onPress,
}: {
  item: CoachWorkoutItem;
  nowMs: number;
  first: boolean;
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
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${digest.name}. ${workoutDayLabel(digest.startedAt, nowMs)}. ${meta}${status ? `. ${status}` : ''}`}
      onPress={onPress}
      scaleTo={0.99}
      style={[styles.row, !first && styles.divider]}
    >
      <View style={styles.rowTop}>
        <Text variant="bodyStrong" numberOfLines={1} style={styles.rowName}>
          {digest.name}
        </Text>
        <Text variant="caption" color="textSecondary">
          {workoutDayLabel(digest.startedAt, nowMs)}
        </Text>
      </View>
      <View style={styles.rowMeta}>
        <Text variant="caption" numberOfLines={1} style={styles.metaText}>
          {meta}
        </Text>
        {status ? (
          <View
            style={[
              styles.pill,
              n > 0 && !item.outsideProgram ? styles.pillChanges : styles.pillPlain,
            ]}
          >
            <Text
              variant="pill"
              color={n > 0 && !item.outsideProgram ? 'accent' : 'textBody'}
              numberOfLines={1}
            >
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
  gap: { gap: space.md },
  card: { backgroundColor: colors.surface, borderRadius: radii.lg, overflow: 'hidden' },
  row: { paddingHorizontal: 14, paddingVertical: 14, gap: 6 },
  divider: { borderTopWidth: 1, borderTopColor: colors.divider },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
  },
  rowName: { flex: 1 },
  rowMeta: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  metaText: { flexShrink: 1 },
  pill: {
    paddingHorizontal: space.sm + 2,
    paddingVertical: 3,
    borderRadius: radii.sm,
    flexShrink: 0,
  },
  pillChanges: { backgroundColor: colors.accentMuted },
  pillPlain: { backgroundColor: colors.fillFaint },
  noteLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  note: { flex: 1, fontStyle: 'italic' },
  more: { height: 48, alignItems: 'center', justifyContent: 'center' },
  empty: { paddingVertical: space.xl },
  center: { textAlign: 'center' },
});
