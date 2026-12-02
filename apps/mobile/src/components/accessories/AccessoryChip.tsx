import { Pressable, StyleSheet } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { haptics } from '../../lib/haptics';
import { colors, motion, space, stroke } from '../../theme';
import { Icon } from '../icons';
import { Text } from '../Text';

/** 34 pt high, radius 17 (design/S9 AccessoryChip). */
const HEIGHT = 34;
/** Up to a 44 pt touch target. */
const SLOP = (44 - HEIGHT) / 2;
/** Tap: 0.9 → 1.06 → 1 in 200 ms. */
const POP = [0.9, 1.06, 1] as const;
const POP_MS = [60, 80, 60] as const;

interface AccessoryChipProps {
  name: string;
  on: boolean;
  onToggle: (on: boolean) => void;
}

/**
 * One accessory of the focused set (AC-2a): off = 1.5 pt `borderStrong` outline and
 * `textSecondary`; on = orange outline and text with a ✓. A switch for screen readers.
 */
export function AccessoryChip({ name, on, onToggle }: AccessoryChipProps) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  function press() {
    if (!reduced) {
      scale.set(
        withSequence(
          withTiming(POP[0], { duration: POP_MS[0], easing: motion.easeOut }),
          withTiming(POP[1], { duration: POP_MS[1], easing: motion.easeOut }),
          withTiming(POP[2], { duration: POP_MS[2], easing: motion.easeOut }),
        ),
      );
    }
    haptics.selection();
    onToggle(!on);
  }

  return (
    <Animated.View style={animated}>
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={name}
        accessibilityState={{ checked: on }}
        hitSlop={{ top: SLOP, bottom: SLOP }}
        onPress={press}
        style={[styles.chip, on ? styles.on : styles.off]}
      >
        {on ? <Icon name="check" size={13} color="accent" strokeWidth={3} /> : null}
        <Text variant="chip" color={on ? 'accent' : 'textSecondary'} numberOfLines={1}>
          {name}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  chip: {
    height: HEIGHT,
    borderRadius: HEIGHT / 2,
    paddingHorizontal: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs + 2,
    borderWidth: stroke.regular,
  },
  off: { borderColor: colors.borderStrong },
  on: { borderColor: colors.accent },
});
