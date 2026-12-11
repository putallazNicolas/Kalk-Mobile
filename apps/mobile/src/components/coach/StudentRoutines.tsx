import type { CoachStudentRoutine } from '@gym/core';
import { StyleSheet, View } from 'react-native';

import { useCoach } from '../../lib/coach/CoachProvider';
import { weeklyTarget } from '../../lib/coach/students';
import { useCoachLoad } from '../../lib/coach/useCoachLoad';
import { colors, radii, space } from '../../theme';
import { AuthNotice } from '../account/AuthNotice';
import { LoadingState } from '../LoadingState';
import { Text } from '../Text';

import { SignalNotice } from './SignalNotice';

/** What a routine's origin says in its tag (design/S12 P5 «Rutinas de Juan · todas»). */
export function originLabel(routine: CoachStudentRoutine, studentName: string): string {
  if (routine.origin === 'mine') return 'TUYA · ASIGNADA';
  if (routine.origin === 'student')
    return `DE ${(studentName.split(' ')[0] ?? studentName).toUpperCase()}`;
  return 'DE OTRO PROFE';
}

/** «Rutinas» of the StudentProfile: all of the student's, read only. */
export function StudentRoutines({
  studentId,
  studentName,
  nowMs,
}: {
  studentId: string;
  studentName: string;
  nowMs: number;
}) {
  const { client } = useCoach();
  const load = useCoachLoad(`routines:${studentId}`, () => client.routines(studentId));
  const view = load.view;
  if (!view) {
    if (load.loading) return <LoadingState />;
    return (
      <AuthNotice
        text={
          load.failure === 'offline'
            ? 'Sin señal. Las rutinas se bajan de internet; probá cuando vuelva.'
            : 'No pudimos cargar las rutinas. Probá de nuevo.'
        }
        actionLabel="Reintentar"
        onAction={load.reload}
      />
    );
  }
  const routines = view.data.routines.filter((r) => !r.archived);
  return (
    <View style={styles.gap}>
      {view.stale ? (
        <SignalNotice nowMs={nowMs} fetchedAt={view.fetchedAt} onRetry={load.reload} />
      ) : null}
      {routines.length === 0 ? (
        <Text variant="bodyM" color="textBody" style={styles.center}>
          {studentName.split(' ')[0]} todavía no tiene rutinas.
        </Text>
      ) : (
        routines.map((r) => {
          const days = weeklyTarget(r.program);
          return (
            <View key={r.routineId} style={styles.card}>
              <View style={styles.top}>
                <Text variant="bodyStrong" numberOfLines={2} style={styles.name}>
                  {r.program.name}
                </Text>
                {r.isActive ? (
                  <View style={styles.active}>
                    <Text variant="pill" color="success">
                      ACTIVA
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text variant="caption" numberOfLines={1}>
                {`${days} ${days === 1 ? 'día' : 'días'}${r.program.weeks.length > 1 ? ` · ${r.program.weeks.length} semanas` : ''}`}
              </Text>
              <Text variant="label" color="textSecondary">
                {originLabel(r, studentName)}
              </Text>
            </View>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.sm + 2 },
  card: { backgroundColor: colors.surface, borderRadius: radii.lg, padding: 14, gap: 4 },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  name: { flex: 1 },
  active: {
    backgroundColor: colors.successMuted,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.sm,
  },
  center: { textAlign: 'center', paddingVertical: space.xl },
});
