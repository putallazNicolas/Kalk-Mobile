import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { colors, hit, space, stroke } from '../theme';

import { PressableScale } from './PressableScale';
import { Text } from './Text';

interface SheetHeaderProps {
  /** Small uppercase line ("Ejercicio 2 de 5 · Piernas"); some sheets (G1) have none. */
  eyebrow?: string;
  /** Large title; omit when the eyebrow plus `subtitle` is enough. */
  title?: string;
  subtitle?: string;
  /** Closes the sheet. Defaults to `router.back()`. */
  onDone?: () => void;
  /** Replaces "Listo" with another text action ("Varios" in the QuickAddSheet, design/G1). */
  action?: { label: string; accessibilityLabel?: string; onPress: () => void };
  bordered?: boolean;
}

/**
 * The grabber every sheet draws at its top (design/P07c: 36 × 5, 8 pt from the edge). Besides
 * signalling "swipe down", it gives the header the air it needs under the iOS 26 sheet corner,
 * where text 8 pt from the edge looked glued to it.
 */
export function SheetGrabber() {
  return (
    <View style={styles.grabberWrap} accessibilityElementsHidden importantForAccessibility="no">
      <View style={styles.grabber} />
    </View>
  );
}

/**
 * Header of the sheet routes (design/P07c, P07d, G1): grabber, eyebrow, title and "Listo". Every
 * sheet uses it, so its top spacing is fixed here once.
 */
export function SheetHeader({
  eyebrow,
  title,
  subtitle,
  onDone,
  action,
  bordered = false,
}: SheetHeaderProps) {
  const router = useRouter();
  return (
    <View style={bordered && styles.bordered}>
      <SheetGrabber />
      <View style={styles.root}>
        <View style={styles.text}>
          {eyebrow ? (
            <Text variant="label" numberOfLines={1}>
              {eyebrow}
            </Text>
          ) : null}
          {title ? (
            <Text variant="sheetTitle" numberOfLines={2} accessibilityRole="header">
              {title}
            </Text>
          ) : null}
          {subtitle ? <Text variant="caption">{subtitle}</Text> : null}
        </View>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={action ? (action.accessibilityLabel ?? action.label) : 'Listo'}
          onPress={
            action?.onPress ??
            onDone ??
            (() => (router.canGoBack() ? router.back() : router.replace('/')))
          }
          style={styles.done}
        >
          {/* Bone, not orange: no orange in any header (design/L5, navigation option A). */}
          <Text variant="bodyStrong" color="textPrimary">
            {action ? action.label : 'Listo'}
          </Text>
        </PressableScale>
      </View>
    </View>
  );
}

const GRABBER_WIDTH = 36;
const GRABBER_HEIGHT = 5;

const styles = StyleSheet.create({
  grabberWrap: { alignItems: 'center', paddingTop: space.sm },
  grabber: {
    width: GRABBER_WIDTH,
    height: GRABBER_HEIGHT,
    borderRadius: GRABBER_HEIGHT / 2,
    backgroundColor: colors.borderStrong,
  },
  root: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: space.sm,
    paddingTop: space.sm,
    paddingBottom: space.sm + 2,
    paddingLeft: space.lg,
    paddingRight: space.sm,
  },
  bordered: { borderBottomWidth: stroke.hairline, borderBottomColor: colors.border },
  text: { flex: 1, minWidth: 0, gap: 2 },
  done: { height: hit.min, paddingHorizontal: space.sm + 2, justifyContent: 'center' },
});
