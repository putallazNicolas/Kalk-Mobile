import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, elevation, hit, motion, radii, space, stroke } from '../theme';

import { Icon } from './icons';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

/** Auto-dismiss delay (design/S4: closes by itself after 3 s). */
const TOAST_MS = 3000;
/** The undo toast (design/S6 UndoToast) stays longer: 5 s. */
export const UNDO_TOAST_MS = 5000;
const UNDO_ICON = 18;
const FROM_Y = -12;
const BADGE = 24;

interface ToastProps {
  message: string;
  /** `undo`: neutral border and a trash icon instead of the green check (design/S6 UndoToast). */
  tone?: 'success' | 'undo';
  /** How long it stays before fading. */
  durationMs?: number;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
}

/**
 * Top toast (design/P08c): success border, check, message and an accent action. Mount it while
 * visible (give it a `key` per message); it slides in, waits 3 s and calls `onDismiss` after fading.
 */
/**
 * Below the header area: the native nav bar (44) and Entrenando's own title/⋯/Finalizar row both
 * end within 64 pt of the safe area, so the toast never covers a header button.
 */
export const TOAST_TOP_OFFSET = 64;
export const toastTop = (insetTop: number) => insetTop + TOAST_TOP_OFFSET;

export function Toast({
  message,
  tone = 'success',
  durationMs = TOAST_MS,
  actionLabel,
  onAction,
  onDismiss,
}: ToastProps) {
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const progress = useSharedValue(0);
  const closing = useRef(false);

  useEffect(() => {
    progress.value = withTiming(1, {
      duration: reduced ? motion.reduced : motion.slow - 60,
      easing: motion.easeOut,
    });
    const timer = setTimeout(() => {
      if (closing.current) return;
      closing.current = true;
      progress.value = withTiming(0, { duration: motion.fast }, (finished) => {
        if (finished) runOnJS(onDismiss)();
      });
    }, durationMs);
    return () => clearTimeout(timer);
  }, [progress, reduced, onDismiss, durationMs]);

  const animated = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: reduced ? 0 : FROM_Y * (1 - progress.value) }],
  }));

  return (
    <View style={[styles.layer, { top: toastTop(insets.top) }]} pointerEvents="box-none">
      <Animated.View
        style={[styles.toast, tone === 'undo' && styles.toastUndo, animated]}
        accessibilityLiveRegion="polite"
      >
        {tone === 'undo' ? (
          <Icon name="trash" size={UNDO_ICON} color="textSecondary" />
        ) : (
          <View style={styles.badge}>
            <Icon name="check" size={14} color="onAccent" strokeWidth={3.4} />
          </View>
        )}
        <Text variant="bodyMSemi" style={styles.message} numberOfLines={2} ellipsizeMode="tail">
          {message}
        </Text>
        {actionLabel ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={actionLabel}
            onPress={() => {
              closing.current = true;
              onAction?.();
              onDismiss();
            }}
            style={styles.action}
          >
            <Text variant="buttonS" color="accent">
              {actionLabel}
            </Text>
          </PressableScale>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: space.lg, right: space.lg, zIndex: 10 },
  toast: {
    minHeight: hit.row,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    paddingLeft: space.lg - 2,
    paddingRight: space.xs + 2,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceRaised,
    borderWidth: stroke.hairline,
    borderColor: colors.successBorderStrong,
    ...elevation.floating,
  },
  toastUndo: { borderColor: colors.borderRaised },
  badge: {
    width: BADGE,
    height: BADGE,
    borderRadius: BADGE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.success,
  },
  message: { flex: 1 },
  action: {
    minHeight: hit.min,
    minWidth: hit.min,
    justifyContent: 'center',
    paddingHorizontal: space.sm + 2,
  },
});
