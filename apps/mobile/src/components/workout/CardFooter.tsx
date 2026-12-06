import { StyleSheet, View } from 'react-native';

import { colors, hit, radii, space, stroke } from '../../theme';
import { Icon } from '../icons';
import { PressableScale } from '../PressableScale';
import { Text } from '../Text';

interface CardFooterProps {
  onAddSet: () => void;
  /** Today's note of the exercise, when there is one. */
  note?: string;
  onEditNote: () => void;
}

/**
 * Foot of the open exercise card (design/S10 CardFooter): "+ Serie" and "Nota de hoy" half and
 * half, both dashed. With a note the second one fills with `raised` and shows it in italics.
 */
export function CardFooter({ onAddSet, note, onEditNote }: CardFooterProps) {
  const text = note?.trim();
  return (
    <View style={styles.row}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="Agregar serie"
        onPress={onAddSet}
        style={[styles.button, styles.dashed, styles.half]}
      >
        <Icon name="add" size={18} color="textBody" strokeWidth={2.6} />
        <Text variant="buttonS" color="textBody">
          Serie
        </Text>
      </PressableScale>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={text ? `Nota de hoy: ${text}` : 'Nota de hoy'}
        onPress={onEditNote}
        style={[
          styles.button,
          text ? styles.filled : styles.dashed,
          text ? styles.wide : styles.half,
        ]}
      >
        {text ? (
          <Text variant="bodyMSemi" numberOfLines={1} ellipsizeMode="tail" style={styles.noteText}>
            {text}
          </Text>
        ) : (
          <>
            <Icon name="note" size={17} color="textBody" strokeWidth={2.2} />
            <Text variant="buttonS" color="textBody">
              Nota de hoy
            </Text>
          </>
        )}
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.sm, marginTop: space.xs + 2 },
  button: {
    minHeight: hit.min,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs + 2,
    borderRadius: radii.md,
  },
  dashed: { borderWidth: stroke.regular, borderStyle: 'dashed', borderColor: colors.borderStrong },
  filled: {
    backgroundColor: colors.surfaceRaised,
    justifyContent: 'flex-start',
    paddingHorizontal: space.md,
  },
  half: { flex: 1, minWidth: 0 },
  wide: { flex: 1.4, minWidth: 0 },
  noteText: { flex: 1, minWidth: 0, fontStyle: 'italic' },
});
