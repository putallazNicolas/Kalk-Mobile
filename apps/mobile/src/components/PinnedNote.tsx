import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radii, space, stroke } from '../theme';

import { Icon } from './icons';
import { Text } from './Text';

interface PinnedNoteProps {
  /** The fixed note (Exercise.notes); empty or missing shows the dashed empty state. */
  note?: string;
  /** Exercise name, for the accessibility label. */
  name: string;
  onPress: () => void;
}

export const PINNED_NOTE_PLACEHOLDER = 'Nota fija: asiento, agarre, polea…';
const HEIGHT = 40;

/**
 * Fixed note of an exercise (design/S10 PinnedNote): one 40 pt line between the card subtitle and
 * the set header. Pin, one line of text with an ellipsis, pencil. Empty: dashed, in gray. Tap opens
 * the NoteComposer.
 */
export function PinnedNote({ note, name, onPress }: PinnedNoteProps) {
  const text = note?.trim();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text ? `Nota fija de ${name}: ${text}` : `Agregar nota fija de ${name}`}
      accessibilityHint="Tocá para editar"
      onPress={onPress}
      style={[styles.row, text ? styles.rowFilled : styles.rowEmpty]}
    >
      <Icon name="pin" size={16} color={text ? 'textPrimary' : 'textTertiary'} />
      <Text
        variant="buttonS"
        color={text ? 'textPrimary' : 'textTertiary'}
        numberOfLines={1}
        ellipsizeMode="tail"
        style={styles.text}
      >
        {text || PINNED_NOTE_PLACEHOLDER}
      </Text>
      <View>
        <Icon name="pencil" size={15} color="textTertiary" />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    height: HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md - 2,
    borderRadius: radii.md,
  },
  rowFilled: { backgroundColor: colors.surfaceRaised },
  rowEmpty: {
    borderWidth: stroke.regular,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
  },
  text: { flex: 1, minWidth: 0 },
});
