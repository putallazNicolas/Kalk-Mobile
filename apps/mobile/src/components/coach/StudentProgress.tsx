import type { CoachStudentExercise, CoachStudentProgressPoint } from '@gym/core';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { useSettings } from '../../data/useSettings';
import { useCoach } from '../../lib/coach/CoachProvider';
import { useCoachLoad } from '../../lib/coach/useCoachLoad';
import { formatDayMonth, formatMonthShort, formatNumber, kgToUnit } from '../../lib/format';
import { colors, radii, space } from '../../theme';
import { AuthNotice } from '../account/AuthNotice';
import { Chip } from '../Chip';
import { LoadingState } from '../LoadingState';
import { ProgressChart, type ChartPoint } from '../progress';
import { Text } from '../Text';

import { SignalNotice } from './SignalNotice';

/** The e1RM series as chart points; a point is a PR when it beats every earlier one (never the first). */
export function chartPointsOf(
  points: readonly CoachStudentProgressPoint[],
  unit: 'kg' | 'lb',
): ChartPoint[] {
  let best = -Infinity;
  return points.map((p, i) => {
    const d = new Date(p.startedAt);
    const pr = i > 0 && p.maxE1rmKg > best + 1e-6;
    best = Math.max(best, p.maxE1rmKg);
    return {
      label: formatDayMonth(d),
      monthKey: `${d.getFullYear()}-${d.getMonth()}`,
      monthLabel: formatMonthShort(d),
      weight: kgToUnit(p.maxWeightKg, unit),
      e1rm: kgToUnit(p.maxE1rmKg, unit),
      // No reps (timed work, or an older server): the chart shows just the weight.
      reps: p.bestSetReps ?? 0,
      pr,
    };
  });
}

function useExercises(studentId: string) {
  const { client } = useCoach();
  return useCoachLoad(`exercises:${studentId}`, () => client.exercises(studentId));
}

/** «Progreso» of the StudentProfile: the e1RM chart of one exercise, from the server. */
export function StudentProgress({ studentId, nowMs }: { studentId: string; nowMs: number }) {
  const { client } = useCoach();
  const { unit } = useSettings();
  const records = useCoachLoad(`records:${studentId}`, () => client.records(studentId));
  const exercises = useExercises(studentId);
  const [picked, setPicked] = useState<string | null>(null);
  const withHistory = useMemo(() => {
    const ids = new Set((records.view?.data.records ?? []).map((r) => r.exerciseId));
    return (exercises.view?.data.exercises ?? []).filter((e) => ids.has(e.exerciseId));
  }, [records.view, exercises.view]);
  const selected = withHistory.find((e) => e.exerciseId === picked) ?? withHistory[0];
  const progress = useCoachLoad(
    `progress:${studentId}:${selected?.exerciseId ?? ''}`,
    () => client.progress(studentId, selected?.exerciseId ?? ''),
    selected !== undefined,
  );

  if (!records.view || !exercises.view) {
    if (records.loading || exercises.loading) return <LoadingState />;
    return (
      <AuthNotice
        text="Sin señal. El progreso se baja de internet; probá cuando vuelva."
        actionLabel="Reintentar"
        onAction={() => {
          records.reload();
          exercises.reload();
        }}
      />
    );
  }
  const stale = records.view.stale || exercises.view.stale || (progress.view?.stale ?? false);
  const points = progress.view?.data.points ?? [];
  return (
    <View style={styles.gap}>
      {stale ? (
        <SignalNotice
          nowMs={nowMs}
          fetchedAt={progress.view?.fetchedAt ?? records.view.fetchedAt}
          onRetry={() => {
            records.reload();
            exercises.reload();
            progress.reload();
          }}
        />
      ) : null}
      {!selected ? (
        <Text variant="bodyM" color="textBody" style={styles.center}>
          Todavía no hay series completadas para mostrar.
        </Text>
      ) : (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
          >
            {withHistory.map((e: CoachStudentExercise) => (
              <Chip
                key={e.exerciseId}
                label={e.name}
                selected={e.exerciseId === selected.exerciseId}
                onPress={() => setPicked(e.exerciseId)}
              />
            ))}
          </ScrollView>
          {progress.view === null ? (
            progress.loading ? (
              <LoadingState />
            ) : (
              <AuthNotice
                text="No pudimos cargar este ejercicio."
                actionLabel="Reintentar"
                onAction={progress.reload}
              />
            )
          ) : points.length === 0 ? (
            <Text variant="bodyM" color="textBody" style={styles.center}>
              Sin sesiones de este ejercicio todavía.
            </Text>
          ) : (
            <View style={styles.chartCard}>
              <ProgressChart
                key={`${selected.exerciseId}-${unit}`}
                points={chartPointsOf(points, unit)}
                unit={unit}
                summary={`e1RM de ${selected.name}, ${points.length} sesiones.`}
              />
            </View>
          )}
        </>
      )}
    </View>
  );
}

/** «Récords» of the StudentProfile: best weight and e1RM per exercise. */
export function StudentRecords({ studentId, nowMs }: { studentId: string; nowMs: number }) {
  const { client } = useCoach();
  const { unit } = useSettings();
  const records = useCoachLoad(`records:${studentId}`, () => client.records(studentId));
  const exercises = useExercises(studentId);
  if (!records.view || !exercises.view) {
    if (records.loading || exercises.loading) return <LoadingState />;
    return (
      <AuthNotice
        text="Sin señal. Los récords se bajan de internet; probá cuando vuelva."
        actionLabel="Reintentar"
        onAction={() => {
          records.reload();
          exercises.reload();
        }}
      />
    );
  }
  const names = new Map(exercises.view.data.exercises.map((e) => [e.exerciseId, e.name]));
  const rows = records.view.data.records.filter((r) => r.maxWeightKg || r.maxE1rmKg);
  return (
    <View style={styles.gap}>
      {records.view.stale ? (
        <SignalNotice nowMs={nowMs} fetchedAt={records.view.fetchedAt} onRetry={records.reload} />
      ) : null}
      {rows.length === 0 ? (
        <Text variant="bodyM" color="textBody" style={styles.center}>
          Todavía no hay récords.
        </Text>
      ) : (
        <View style={styles.card}>
          {rows.map((r, i) => (
            <View key={r.exerciseId} style={[styles.record, i > 0 && styles.divider]}>
              <View style={styles.recordName}>
                <Text variant="bodyStrong" numberOfLines={2}>
                  {names.get(r.exerciseId) ?? 'Ejercicio'}
                </Text>
                {r.maxWeightKg ? (
                  <Text variant="caption">{formatDayMonth(r.maxWeightKg.achievedAt)}</Text>
                ) : null}
              </View>
              <View style={styles.recordNums}>
                {r.maxWeightKg ? (
                  <Text variant="numRow">{`${formatNumber(kgToUnit(r.maxWeightKg.value, unit))} ${unit}`}</Text>
                ) : null}
                {r.maxE1rmKg ? (
                  <Text
                    variant="numS"
                    color="textSecondary"
                  >{`e1RM ${formatNumber(kgToUnit(r.maxE1rmKg.value, unit))}`}</Text>
                ) : null}
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.md },
  chips: { gap: space.sm, paddingRight: space.lg },
  chartCard: { backgroundColor: colors.surface, borderRadius: radii.lg, padding: space.md },
  card: { backgroundColor: colors.surface, borderRadius: radii.lg, overflow: 'hidden' },
  record: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: 14 },
  divider: { borderTopWidth: 1, borderTopColor: colors.divider },
  recordName: { flex: 1, gap: 2 },
  recordNums: { alignItems: 'flex-end' },
  center: { textAlign: 'center', paddingVertical: space.xl },
});
