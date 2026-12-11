import type { WorkoutComment } from '@gym/core';
import { StyleSheet, View } from 'react-native';

import { timeAgo } from '../../lib/coach/timeAgo';
import { firstNameOf } from '../../lib/coach/names';
import { colors, radii, space, stroke } from '../../theme';
import { Text } from '../Text';

import { Avatar } from './Avatar';

interface CoachCommentProps {
  comment: Pick<WorkoutComment, 'authorName' | 'text' | 'createdAt'>;
  /** Not seen yet: the «Nuevo» pill and the orange border. */
  isNew?: boolean;
  nowMs: number;
}

/**
 * A coach's comment on a workout (design/S12 CoachComment, P8): avatar 36, «Lucía · hace 20 min»,
 * «Nuevo» and a 50 % orange border until it was seen, the whole text (no «ver más»).
 */
export function CoachComment({ comment, isNew = false, nowMs }: CoachCommentProps) {
  const name = firstNameOf(comment.authorName);
  const ago = timeAgo(comment.createdAt, nowMs);
  return (
    <View
      accessible
      accessibilityLabel={`Comentario de ${name}, ${ago}${isNew ? ', nuevo' : ''}: ${comment.text}`}
      style={[styles.card, isNew && styles.cardNew]}
    >
      <Avatar name={comment.authorName} size={36} />
      <View style={styles.body}>
        <View style={styles.head}>
          <Text variant="caption" color="textSecondary" numberOfLines={1} style={styles.headText}>
            <Text variant="segment" color="textPrimary">
              {name}
            </Text>
            {` · ${ago}`}
          </Text>
          {isNew ? (
            <View style={styles.pill}>
              <Text variant="pill" color="accent">
                Nuevo
              </Text>
            </View>
          ) : null}
        </View>
        <Text variant="bodyM">{comment.text}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.md + 2,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: stroke.hairline,
    borderColor: colors.transparent,
  },
  cardNew: { borderColor: colors.accentBorder },
  body: { flex: 1, minWidth: 0, gap: space.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  headText: { flexShrink: 1 },
  pill: {
    height: 24,
    paddingHorizontal: 9,
    borderRadius: radii.pill,
    backgroundColor: colors.accentMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
