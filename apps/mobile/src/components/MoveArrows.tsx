import { StyleSheet, View } from 'react-native';

import { colors, hit, radii, stroke } from '../theme';

import { Icon } from './icons';
import { PressableScale } from './PressableScale';

interface MoveArrowsProps {
  /** Spoken name of the item ("Sentadilla trasera"). */
  name: string;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMove: (delta: -1 | 1) => void;
  /** Stands alone as its own bordered chip (the block arrows of a group) instead of closing a row. */
  framed?: boolean;
}

const ARROWS_WIDTH = 48;

/** Stacked up/down buttons on the right edge of a reorderable row (Armar día, Reordenar). */
export function MoveArrows({
  name,
  canMoveUp,
  canMoveDown,
  onMove,
  framed = false,
}: MoveArrowsProps) {
  return (
    <View style={framed ? styles.framed : styles.arrows}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`Subir ${name}`}
        accessibilityState={{ disabled: !canMoveUp }}
        disabled={!canMoveUp}
        onPress={() => onMove(-1)}
        style={[styles.arrow, !canMoveUp && styles.arrowOff]}
      >
        <Icon name="up" size={20} color="textBody" strokeWidth={2.4} />
      </PressableScale>
      <View style={styles.arrowDivider} />
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`Bajar ${name}`}
        accessibilityState={{ disabled: !canMoveDown }}
        disabled={!canMoveDown}
        onPress={() => onMove(1)}
        style={[styles.arrow, !canMoveDown && styles.arrowOff]}
      >
        <Icon name="down" size={20} color="textBody" strokeWidth={2.4} />
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  arrows: {
    width: ARROWS_WIDTH,
    borderLeftWidth: stroke.hairline,
    borderLeftColor: colors.border,
  },
  framed: {
    width: ARROWS_WIDTH,
    borderRadius: radii.xl,
    borderWidth: stroke.hairline,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  arrow: { flex: 1, minHeight: hit.min, alignItems: 'center', justifyContent: 'center' },
  arrowOff: { opacity: 0.3 },
  arrowDivider: { height: stroke.hairline, backgroundColor: colors.border },
});
