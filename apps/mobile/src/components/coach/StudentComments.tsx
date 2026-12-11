import { StyleSheet, View } from 'react-native';

import { useRepositories } from '../../data/DataProvider';
import { useAsync } from '../../data/useAsync';
import { firstNameOf } from '../../lib/coach/names';
import { useStudentComments } from '../../lib/coach/useStudentComments';
import { useNow } from '../../lib/useNow';
import { colors, radii, space } from '../../theme';
import { Text } from '../Text';

import { Avatar } from './Avatar';
import { CoachComment } from './CoachComment';

/** A workout finished this recently is «al terminar»: the line that says the coach will see it. */
const JUST_FINISHED_MS = 30 * 60_000;

/**
 * What the coach said about a workout (design/P8), above its sets in the workout detail and the
 * Resumen: «COMENTARIO DE TU PROFE» with one card per comment (several, oldest first), «Nuevo» on
 * the ones not seen before. Right after finishing a workout of a coach's program with no comment
 * yet, a line says the coach will see it. Nothing at all for a workout with neither.
 */
export function StudentComments({
  workoutId,
  routineId,
  finishedAt,
}: {
  workoutId: string;
  routineId?: string;
  finishedAt?: string;
}) {
  const repos = useRepositories();
  const { comments, newIds } = useStudentComments(workoutId);
  const nowMs = useNow(60_000);
  const coach = useAsync(async () => {
    const routine = routineId ? await repos.routines.getById(routineId) : null;
    return routine?.readOnly === true ? (routine.authorName ?? null) : null;
  }, [repos, routineId]).data;
  const recent =
    finishedAt !== undefined && nowMs - new Date(finishedAt).getTime() < JUST_FINISHED_MS;

  if (comments.length === 0) {
    if (!coach || !recent) return null;
    return (
      <View style={styles.will}>
        <Avatar name={coach} size={28} />
        <Text variant="bodyS" color="textBody" style={styles.willText}>
          {`${firstNameOf(coach)} lo va a ver cuando suba. Si te comenta, te avisamos.`}
        </Text>
      </View>
    );
  }
  return (
    <View style={styles.section}>
      <Text variant="label" color="textSecondary">
        {comments.length === 1 ? 'Comentario de tu profe' : 'Comentarios de tus profes'}
      </Text>
      {comments.map((c) => (
        <CoachComment key={c.id} comment={c} isNew={newIds.has(c.id)} nowMs={nowMs} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.sm },
  will: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md - 2,
    paddingVertical: space.md,
    paddingHorizontal: space.md + 2,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
  },
  willText: { flex: 1 },
});
