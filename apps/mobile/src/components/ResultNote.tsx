import { StyleSheet, View } from 'react-native';

import { colors, radii, space } from '../theme';

import { Icon } from './icons';
import { Text } from './Text';

interface ResultNoteProps {
  /** Today's note of the exercise in that workout (WorkoutExercise.note). Empty renders nothing. */
  note?: string;
  /** Exercise name, for the accessibility label. */
  name: string;
  /** `inline`: under a row (Resumen table, Progreso history). `box`: raised box in the detail. */
  variant: 'inline' | 'box';
}

/**
 * Today's note under a result (design/N3): a speech balloon and the text in italics, wrapping to as
 * many lines as it needs. Read only; it is edited in Entrenando or the NoteComposer.
 */
export function ResultNote({ note, name, variant }: ResultNoteProps) {
  const text = note?.trim();
  if (!text) return null;
  const box = variant === 'box';
  return (
    <View
      accessible
      accessibilityLabel={`Nota de hoy de ${name}: ${text}`}
      style={box ? styles.box : styles.inline}
    >
      <View style={styles.icon}>
        <Icon name="note" size={box ? 15 : 13} color="textSecondary" strokeWidth={2} />
      </View>
      <Text variant={box ? 'noteBox' : 'noteInline'} color="textBody" style={styles.text}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  inline: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, paddingTop: 2 },
  box: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm + 2,
    marginTop: space.xs + 2,
    paddingHorizontal: space.md - 2,
    paddingVertical: space.sm + 2,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceRaised,
  },
  icon: { paddingTop: 3 },
  text: { flex: 1, minWidth: 0 },
});
